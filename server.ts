import cors from "@fastify/cors";
import { formateDate } from "./utils";
const fastify = require("fastify");
const app = fastify();
const users = require("./Database/UserSchema");
const orderDB = require("./Database/OrderSchema");
const DailyCounter = require("./Database/DailyCounter");
const menuItemDB = require("./Database/MenuItemSchema");
const categoryDB = require("./Database/CategorySchema");
const mongoosed = require("mongoose");
require("dotenv").config();

// SERVER_ROLE:
// - "local"  (default): local Mongo + optional Atlas, full CRUD
// - "remote": Atlas-only, READ-ONLY (all mutating routes return 405)
const SERVER_ROLE = process.env.SERVER_ROLE || "local";
const IS_REMOTE = SERVER_ROLE === "remote";

const start = async () => {
  await app.register(cors, {
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    preflight: true,
  });


  // Local MongoDB connection (disabled in remote role)
  try {
    if (!IS_REMOTE && !process.env.RENDER) {
      const localMongoUri = process.env.LOCAL_MONGODB_URI || "mongodb://127.0.0.1:27017/devDB";
      await mongoosed.connect(localMongoUri, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log("✅ Connected to Local MongoDB");
    } else if (IS_REMOTE) {
      console.log("🌍 SERVER_ROLE=remote — skipping local MongoDB");
    } else {
      console.log("🌍 Running on Render — skipping local MongoDB");
    }
  } catch (e: any) {
    console.error("❌ Local DB connection error:", e?.message || e);
    if (!IS_REMOTE && !process.env.RENDER) {
      console.error(
        "💡 Start MongoDB locally (or set LOCAL_MONGODB_URI), then restart the server."
      );
      process.exit(1);
    }
  }
  let atlasConn: any;
  let AtlasOrder: any;
  let AtlasUser: any;
  let AtlasDailyCounter: any;
  let AtlasMenuItem: any;
  let AtlasCategory: any;
  try {
    const atlasMongoUri = process.env.MONGODB_URI;
    if (atlasMongoUri) {
      atlasConn = mongoosed.createConnection(atlasMongoUri, {
        serverSelectionTimeoutMS: 5000,
        // Fail fast when disconnected — never buffer mirrors (avoids long hangs and extra rejections).
        bufferCommands: false,
      });
      atlasConn.on("connected", () => console.log("✅ MongoDB Atlas connected"));
      atlasConn.on("error", (err: any) => console.error("❌ Atlas connection error:", err?.message || err));
      void atlasConn.asPromise().catch((err: any) => {
        console.warn("⚠️  Atlas did not connect; continuing with local Mongo only:", err?.message || err);
      });
      // Reuse existing schemas via model.schema for multi-connection setup
      AtlasOrder = atlasConn.model("Order", orderDB.schema);
      AtlasUser = atlasConn.model("User", users.schema);
      AtlasDailyCounter = atlasConn.model("DailyCounter", DailyCounter.schema);
      AtlasMenuItem = atlasConn.model("MenuItem", menuItemDB.schema);
      AtlasCategory = atlasConn.model("Category", categoryDB.schema);
    } else {
      console.warn("⚠️  MONGODB_URI not set; /atlas routes will be unavailable");
    }
  } catch (e) {
    console.error(e);
  }

  /** Best-effort Atlas writes: never block local flow; skip entirely unless Atlas socket is connected. */
  function atlasMirror(opName: string, fn: () => Promise<any>) {
    if (IS_REMOTE || !atlasConn || atlasConn.readyState !== 1) return;
    fn().catch((err: any) => console.error(`Atlas mirror failed (${opName}):`, err?.message || err));
  }

  // Secondary connection to MongoDB Atlas for prefixed `/atlas` routes


  app.get("/get-data", async (request: any, reply: any) => {
    try {
      const allOrders = await orderDB.find({}).sort({ createdAt: -1 });
      reply.send(allOrders);
    } catch (err) {
      console.log(err);
    }
  });

  // ===================== MENU (local) =====================
  app.get("/menu", async (request: any, reply: any) => {
    try {
      const items = await menuItemDB.find({}).sort({ category: 1, sortOrder: 1, label: 1 });
      reply.send(items);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to fetch menu" });
    }
  });

  app.get("/menu/categories", async (request: any, reply: any) => {
    try {
      const [defined, fromItems] = await Promise.all([
        categoryDB.find({}).sort({ sortOrder: 1, label: 1 }).select("label"),
        menuItemDB.distinct("category"),
      ]);
      const definedLabels = defined.map((c: any) => c.label);
      const extra = (fromItems || []).filter((c: string) => !definedLabels.includes(c));
      reply.send([...definedLabels, ...extra.sort()]);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to fetch categories" });
    }
  });

  app.get("/categories", async (request: any, reply: any) => {
    try {
      const list = await categoryDB.find({}).sort({ sortOrder: 1, label: 1 });
      reply.send(list);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to fetch categories" });
    }
  });

  app.post("/categories", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { label, sortOrder } = request.body || {};
      if (!label || typeof label !== "string" || !label.trim()) {
        return reply.code(400).send({ error: "label is required" });
      }
      const nextOrder = sortOrder != null ? Number(sortOrder) : 0;
      const dup = await categoryDB.findOne({ sortOrder: nextOrder }).select("label").lean();
      if (dup) {
        const maxRow = await categoryDB.findOne().sort({ sortOrder: -1 }).select("sortOrder").lean();
        const bumpTo = (maxRow?.sortOrder ?? 0) + 1;
        await categoryDB.updateOne({ _id: dup._id }, { $set: { sortOrder: bumpTo } });
        atlasMirror("bump category for slot", () =>
          AtlasCategory.updateOne({ label: dup.label }, { $set: { sortOrder: bumpTo } })
        );
      }
      const created = await categoryDB.create({
        label: label.trim(),
        sortOrder: nextOrder,
      });
      atlasMirror("create category", () =>
        AtlasCategory.create({
          label: created.label,
          sortOrder: created.sortOrder,
        })
      );
      reply.send(created);
    } catch (err: any) {
      if (err?.code === 11000) return reply.code(400).send({ error: "Category already exists" });
      console.error(err);
      reply.code(500).send({ error: "Failed to create category" });
    }
  });

  app.put("/categories/:id", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { id } = request.params;
      const { label, sortOrder } = request.body || {};
      const current = await categoryDB.findById(id);
      if (!current) return reply.code(404).send({ error: "Category not found" });

      const update: any = {};
      if (label != null) update.label = String(label).trim();

      let swappedOtherId: string | null = null;
      if (sortOrder != null) {
        const nextOrder = Number(sortOrder);
        const oldOrder = current.sortOrder ?? 0;
        if (nextOrder !== oldOrder) {
          const other = await categoryDB.findOne({ sortOrder: nextOrder, _id: { $ne: id } });
          if (other) {
            await categoryDB.findByIdAndUpdate(other._id, { sortOrder: oldOrder });
            swappedOtherId = String(other._id);
          }
          update.sortOrder = nextOrder;
        }
      }

      const updated = await categoryDB.findByIdAndUpdate(id, update, { new: true });
      if (!updated) return reply.code(404).send({ error: "Category not found" });
      if (swappedOtherId) {
        const otherFresh = await categoryDB.findById(swappedOtherId).lean();
        if (otherFresh?.label != null) {
          atlasMirror("category swap peer", () =>
            AtlasCategory.updateOne(
              { label: String(otherFresh.label) },
              { $set: { sortOrder: otherFresh.sortOrder ?? 0 } }
            )
          );
        }
      }
      atlasMirror("category update", () =>
        AtlasCategory.updateOne(
          { label: String(current.label) },
          {
            $set: {
              ...(label != null ? { label: String(label).trim() } : {}),
              sortOrder: updated.sortOrder ?? 0,
            },
          }
        )
      );
      reply.send(updated);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to update category" });
    }
  });

  app.delete("/categories/:id", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { id } = request.params;
      const deleted = await categoryDB.findByIdAndDelete(id);
      if (!deleted) return reply.code(404).send({ error: "Category not found" });
      atlasMirror("delete category", () => AtlasCategory.findByIdAndDelete(id));
      reply.send({ ok: true });
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to delete category" });
    }
  });

  app.post("/seed-categories", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const list = request.body?.categories;
      if (!Array.isArray(list) || list.length === 0) {
        return reply.code(400).send({ error: "Body must contain an array 'categories' with { label, sortOrder? }" });
      }
      const toInsert = list.map((c: any, index: number) => ({
        label: String(c?.label ?? "").trim(),
        sortOrder: c?.sortOrder != null ? Number(c.sortOrder) : index,
      })).filter((c: any) => c.label);
      await categoryDB.deleteMany({});
      const created = await categoryDB.insertMany(toInsert);
      atlasMirror("seed categories", () =>
        AtlasCategory.deleteMany({}).then(() => AtlasCategory.insertMany(toInsert))
      );
      reply.send({ ok: true, count: created.length });
    } catch (err: any) {
      console.error(err);
      reply.code(500).send({ error: "Failed to seed categories" });
    }
  });

  app.post("/menu", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { label, value, price, category, sortOrder } = request.body || {};
      if (!label || !value || price == null || !category) {
        return reply.code(400).send({ error: "label, value, price, and category are required" });
      }
      const cat = String(category);
      let finalSort = sortOrder != null ? Number(sortOrder) : null;
      if (finalSort === null || Number.isNaN(finalSort)) {
        const maxRow = await menuItemDB.findOne({ category: cat }).sort({ sortOrder: -1 }).select("sortOrder").lean();
        finalSort = (maxRow?.sortOrder ?? -1) + 1;
      } else {
        const dup = await menuItemDB.findOne({ category: cat, sortOrder: finalSort }).lean();
        if (dup) {
          const maxRow = await menuItemDB.findOne({ category: cat }).sort({ sortOrder: -1 }).select("sortOrder").lean();
          await menuItemDB.updateOne({ _id: dup._id }, { $set: { sortOrder: (maxRow?.sortOrder ?? 0) + 1 } });
        }
      }
      const created = await menuItemDB.create({ label, value, price, category: cat, sortOrder: finalSort });
      atlasMirror("create menu item", () =>
        AtlasMenuItem.create({ label, value, price, category: cat, sortOrder: finalSort })
      );
      reply.send(created);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to create menu item" });
    }
  });

  app.put("/menu/:id", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { id } = request.params;
      const { label, value, price, category, sortOrder } = request.body || {};
      const current = await menuItemDB.findById(id);
      if (!current) return reply.code(404).send({ error: "Menu item not found" });

      const update: any = {};
      if (label != null) update.label = label;
      if (value != null) update.value = value;
      if (price != null) update.price = price;

      const newCat = category != null ? String(category) : null;
      const catAfter = newCat ?? String(current.category);
      const catChanged = newCat != null && newCat !== String(current.category);
      if (newCat != null) update.category = newCat;

      if (sortOrder != null) {
        const next = Number(sortOrder);
        const old = current.sortOrder ?? 0;
        if (!catChanged) {
          if (next !== old) {
            const other = await menuItemDB.findOne({
              category: String(current.category),
              sortOrder: next,
              _id: { $ne: id },
            });
            if (other) {
              await menuItemDB.findByIdAndUpdate(other._id, { sortOrder: old });
            }
            update.sortOrder = next;
          }
        } else {
          const other = await menuItemDB.findOne({ category: catAfter, sortOrder: next, _id: { $ne: id } });
          if (other) {
            const maxRow = await menuItemDB
              .findOne({ category: catAfter, _id: { $ne: id } })
              .sort({ sortOrder: -1 })
              .select("sortOrder")
              .lean();
            await menuItemDB.findByIdAndUpdate(other._id, { sortOrder: (maxRow?.sortOrder ?? 0) + 1 });
          }
          update.sortOrder = next;
        }
      } else if (catChanged) {
        const maxRow = await menuItemDB
          .findOne({ category: catAfter, _id: { $ne: id } })
          .sort({ sortOrder: -1 })
          .select("sortOrder")
          .lean();
        update.sortOrder = (maxRow?.sortOrder ?? -1) + 1;
      }

      const updated = await menuItemDB.findByIdAndUpdate(id, update, { new: true });
      if (!updated) return reply.code(404).send({ error: "Menu item not found" });
      atlasMirror("update menu item", () => AtlasMenuItem.findByIdAndUpdate(id, update, { new: true }));
      reply.send(updated);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to update menu item" });
    }
  });

  app.delete("/menu/:id", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { id } = request.params;
      const deleted = await menuItemDB.findByIdAndDelete(id);
      if (!deleted) return reply.code(404).send({ error: "Menu item not found" });
      atlasMirror("delete menu item", () => AtlasMenuItem.findByIdAndDelete(id));
      reply.send({ ok: true });
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to delete menu item" });
    }
  });

  app.post("/seed-menu", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const items = request.body?.items;
      if (!Array.isArray(items) || items.length === 0) {
        return reply.code(400).send({ error: "Body must contain an array 'items'" });
      }
      await menuItemDB.deleteMany({});
      const perCatIndex: Record<string, number> = {};
      const enriched = (items as any[]).map((raw) => {
        const c = String(raw.category ?? "");
        let so = raw.sortOrder;
        if (so == null || so === "") {
          perCatIndex[c] = (perCatIndex[c] ?? -1) + 1;
          so = perCatIndex[c];
        }
        return { ...raw, category: c, sortOrder: Number(so) };
      });
      const created = await menuItemDB.insertMany(enriched);
      atlasMirror("seed menu", () => AtlasMenuItem.deleteMany({}).then(() => AtlasMenuItem.insertMany(enriched)));
      reply.send({ ok: true, count: created.length });
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to seed menu" });
    }
  });

  app.get("/most-selling-unit/:customDate", async (request: any, reply: any) => {
    try {
      const { customDate } = request.params;
      const targetDate = new Date(customDate);
      const formatedDate = formateDate(targetDate);
      const customAggregate: any = [
        { $unwind: "$orderDetails" },
        {
          $group: {
            _id: "$orderDetails.itemName",
            itemCount: { $sum: "$orderDetails.itemQuantity" },
          },
        },
        { $sort: { itemCount: -1 } },
        { $limit: 1 },
      ];
      if (customDate !== "all") {
        customAggregate.unshift({
          $match: {
            createdAt: {
              $gt: formatedDate.startDate,
              $lt: formatedDate.endDate,
            },
          },
        });
      }
      const mostSellingUnit = await orderDB.aggregate(customAggregate);
      reply.send(mostSellingUnit[0]);
    } catch (err) { }
  });

  const latestRecord = async () => {
    return await orderDB
      .find({})
      .sort({ orderNumber: -1 })
      .limit(1)
      .select("orderNumber dailyOrderNumber");
  };

  app.get("/latest-order", async (request: any, reply: any) => {
    return await latestRecord();
  });

  app.get("/total-sale-by-date/:id", async (request: any, reply: any) => {
    const { id } = request.params;
    const targetDate = new Date(id);
    const formatedDate = formateDate(targetDate);
    const customAggregate: any = [
      {
        $unwind: "$orderDetails",
      },
      {
        $project: {
          totalPrice: {
            $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"],
          },
        },
      },
      {
        $group: {
          _id: null,
          totalPrice: { $sum: "$totalPrice" },
        },
      },
      {
        $project: { totalPrice: 1, _id: 0 },
      },
    ];

    if (id !== "all") {
      customAggregate.unshift({
        $match: {
          createdAt: {
            $gt: formatedDate.startDate,
            $lt: formatedDate.endDate,
          },
        },
      });
    }
    const results = await orderDB.aggregate(customAggregate);
    reply.send(results[0]);
  });

  // Total sale between two dates (inclusive of days)
  // GET /total-sale-range?start=YYYY-MM-DD&end=YYYY-MM-DD
  app.get("/total-sale-range", async (request: any, reply: any) => {
    try {
      const { start, end } = request.query as { start?: string; end?: string };
      if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
      const startBounds = formateDate(new Date(start));
      const endBounds = formateDate(new Date(end));

      const pipeline: any[] = [
        {
          $match: {
            createdAt: {
              $gt: startBounds.startDate,
              $lt: endBounds.endDate,
            },
          },
        },
        { $unwind: "$orderDetails" },
        { $project: { totalPrice: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } } },
        { $group: { _id: null, totalPrice: { $sum: "$totalPrice" } } },
        { $project: { totalPrice: 1, _id: 0 } },
      ];

      const results = await orderDB.aggregate(pipeline);
      reply.send(results[0] || { totalPrice: 0 });
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to compute total sale range" });
    }
  });

  // Total customers (orders count) between two dates
  // GET /total-customers-range?start=YYYY-MM-DD&end=YYYY-MM-DD
  app.get("/total-customers-range", async (request: any, reply: any) => {
    try {
      const { start, end } = request.query as { start?: string; end?: string };
      if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
      const startBounds = formateDate(new Date(start));
      const endBounds = formateDate(new Date(end));

      const totalCount = await orderDB.countDocuments({
        createdAt: { $gt: startBounds.startDate, $lt: endBounds.endDate },
      });
      reply.send({ totalCount });
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to compute customers range" });
    }
  });

  // Total items sold between two dates
  // GET /total-items-sold-range?start=YYYY-MM-DD&end=YYYY-MM-DD
  app.get("/total-items-sold-range", async (request: any, reply: any) => {
    try {
      const { start, end } = request.query as { start?: string; end?: string };
      if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
      const startBounds = formateDate(new Date(start));
      const endBounds = formateDate(new Date(end));

      const pipeline: any[] = [
        { $match: { createdAt: { $gt: startBounds.startDate, $lt: endBounds.endDate } } },
        { $group: { _id: null, totalCount: { $sum: { $size: "$orderDetails" } } } },
        { $project: { totalCount: 1, _id: 0 } },
      ];
      const results = await orderDB.aggregate(pipeline);
      reply.send(results[0] || { totalCount: 0 });
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to compute items sold range" });
    }
  });

  app.get("/date/:id/:page", async (request: any, reply: any) => {
    try {
      if (request.params.id === "all") {
        const totalCount = await orderDB.countDocuments({});
        const order = await orderDB
          .find({})
          .sort({ createdAt: -1 })
          .limit(10)
          .skip((request.params.page - 1) * 10);
        return reply.send({ order, totalCount });
      }
      const targetDate = new Date(request.params.id);
      const formatedDate = formateDate(targetDate);
      const totalCount = await orderDB.countDocuments({
        createdAt: {
          $gt: formatedDate.startDate,
          $lt: formatedDate.endDate,
        },
      });

      const order = await orderDB
        .find({
          createdAt: {
            $gt: formatedDate.startDate,
            $lt: formatedDate.endDate,
          },
        })
        .sort({ createdAt: -1 })
        .limit(10)
        .skip((request.params.page - 1) * 10);
      reply.send({ order, totalCount });
    } catch (err) {
      console.log(err);
    }
  });

  app.get("/total-items-sold/:id", async (request: any, reply: any) => {
    try {
      const targetDate = new Date(request.params.id);
      const formatedDate = formateDate(targetDate);

      const customAggregate: any = [
        {
          $group: {
            _id: null,
            totalCount: { $sum: { $size: "$orderDetails" } },
          },
        },
        {
          $project: {
            totalCount: 1,
            _id: 0,
          },
        },
      ];

      if (request.params.id !== "all") {
        customAggregate.unshift({
          $match: {
            createdAt: {
              $gt: formatedDate.startDate,
              $lt: formatedDate.endDate,
            },
          },
        });
      }

      const finalData = await orderDB.aggregate(customAggregate);

      reply.send(finalData[0]);
    } catch (err) {
      console.log(err);
    }
  });

  // Sales by Product (local)
  app.get("/sales-by-product", async (request: any, reply: any) => {
    try {
      const { date, category } = request.query as { date?: string; category?: string };
      const pipeline: any[] = [];
      if (date && date !== "all") {
        const targetDate = new Date(date);
        const { startDate, endDate } = formateDate(targetDate);
        pipeline.push({ $match: { createdAt: { $gt: startDate, $lt: endDate } } });
      }
      pipeline.push({ $unwind: "$orderDetails" });
      if (category) pipeline.push({ $match: { "orderDetails.itemCategory": category } });
      pipeline.push({
        $group: {
          _id: "$orderDetails.itemName",
          category: { $first: "$orderDetails.itemCategory" },
          totalQuantity: { $sum: "$orderDetails.itemQuantity" },
          totalSales: { $sum: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } },
          lastSoldAt: { $max: "$createdAt" },
        },
      });
      // Sort by units sold, high to low
      pipeline.push({ $sort: { totalQuantity: -1 } });
      const results = await orderDB.aggregate(pipeline);
      reply.send(results);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to compute sales by product" });
    }
  });

  // Sales by Product between two dates (local)
  app.get("/sales-by-product-range", async (request: any, reply: any) => {
    try {
      const { start, end, category } = request.query as { start?: string; end?: string; category?: string };
      if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
      const startBounds = formateDate(new Date(start));
      const endBounds = formateDate(new Date(end));

      const pipeline: any[] = [
        { $match: { createdAt: { $gt: startBounds.startDate, $lt: endBounds.endDate } } },
        { $unwind: "$orderDetails" },
      ];
      if (category) pipeline.push({ $match: { "orderDetails.itemCategory": category } });
      pipeline.push({
        $group: {
          _id: "$orderDetails.itemName",
          category: { $first: "$orderDetails.itemCategory" },
          totalQuantity: { $sum: "$orderDetails.itemQuantity" },
          totalSales: { $sum: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } },
          lastSoldAt: { $max: "$createdAt" },
        },
      });
      // Sort by units sold, high to low
      pipeline.push({ $sort: { totalQuantity: -1 } });
      const results = await orderDB.aggregate(pipeline);
      reply.send(results);
    } catch (err) {
      console.error(err);
      reply.code(500).send({ error: "Failed to compute sales by product range" });
    }
  });

  // ===================== ATLAS-PREFIXED ROUTES =====================
  // Only register if Atlas connection is available
  if (AtlasOrder && AtlasUser) {
    app.get("/atlas/get-data", async (request: any, reply: any) => {
      try {
        const allOrders = await AtlasOrder.find({}).sort({ createdAt: -1 });
        reply.send(allOrders);
      } catch (err) {
        console.log(err);
      }
    });

    app.get("/atlas/most-selling-unit/:customDate", async (request: any, reply: any) => {
      try {
        const { customDate } = request.params;
        const targetDate = new Date(customDate);
        const formatedDate = formateDate(targetDate);
        const customAggregate: any = [
          { $unwind: "$orderDetails" },
          { $group: { _id: "$orderDetails.itemName", itemCount: { $sum: "$orderDetails.itemQuantity" } } },
          { $sort: { itemCount: -1 } },
          { $limit: 1 },
        ];
        if (customDate !== "all") {
          customAggregate.unshift({ $match: { createdAt: { $gt: formatedDate.startDate, $lt: formatedDate.endDate } } });
        }
        const mostSellingUnit = await AtlasOrder.aggregate(customAggregate);
        reply.send(mostSellingUnit[0]);
      } catch (err) { }
    });

    const atlasLatestRecord = async () => {
      return await AtlasOrder.find({}).sort({ orderNumber: -1 }).limit(1).select("orderNumber");
    };

    app.get("/atlas/latest-order", async (request: any, reply: any) => {
      return await atlasLatestRecord();
    });

    app.get("/atlas/total-sale-by-date/:id", async (request: any, reply: any) => {
      const { id } = request.params;
      const targetDate = new Date(id);
      const formatedDate = formateDate(targetDate);
      const customAggregate: any = [
        { $unwind: "$orderDetails" },
        { $project: { totalPrice: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } } },
        { $group: { _id: null, totalPrice: { $sum: "$totalPrice" } } },
        { $project: { totalPrice: 1, _id: 0 } },
      ];
      if (id !== "all") {
        customAggregate.unshift({ $match: { createdAt: { $gt: formatedDate.startDate, $lt: formatedDate.endDate } } });
      }
      const results = await AtlasOrder.aggregate(customAggregate);
      reply.send(results[0]);
    });

    // Total sale between two dates (inclusive of days) - Atlas
    // GET /atlas/total-sale-range?start=YYYY-MM-DD&end=YYYY-MM-DD
    app.get("/atlas/total-sale-range", async (request: any, reply: any) => {
      try {
        const { start, end } = request.query as { start?: string; end?: string };
        if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
        const startBounds = formateDate(new Date(start));
        const endBounds = formateDate(new Date(end));

        const pipeline: any[] = [
          {
            $match: {
              createdAt: {
                $gt: startBounds.startDate,
                $lt: endBounds.endDate,
              },
            },
          },
          { $unwind: "$orderDetails" },
          { $project: { totalPrice: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } } },
          { $group: { _id: null, totalPrice: { $sum: "$totalPrice" } } },
          { $project: { totalPrice: 1, _id: 0 } },
        ];

        const results = await AtlasOrder.aggregate(pipeline);
        reply.send(results[0] || { totalPrice: 0 });
      } catch (err) {
        console.error(err);
        reply.code(500).send({ error: "Failed to compute total sale range (atlas)" });
      }
    });

    // Total customers (orders count) between two dates - Atlas
    app.get("/atlas/total-customers-range", async (request: any, reply: any) => {
      try {
        const { start, end } = request.query as { start?: string; end?: string };
        if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
        const startBounds = formateDate(new Date(start));
        const endBounds = formateDate(new Date(end));

        const totalCount = await AtlasOrder.countDocuments({
          createdAt: { $gt: startBounds.startDate, $lt: endBounds.endDate },
        });
        reply.send({ totalCount });
      } catch (err) {
        console.error(err);
        reply.code(500).send({ error: "Failed to compute customers range (atlas)" });
      }
    });

    // Total items sold between two dates - Atlas
    app.get("/atlas/total-items-sold-range", async (request: any, reply: any) => {
      try {
        const { start, end } = request.query as { start?: string; end?: string };
        if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
        const startBounds = formateDate(new Date(start));
        const endBounds = formateDate(new Date(end));

        const pipeline: any[] = [
          { $match: { createdAt: { $gt: startBounds.startDate, $lt: endBounds.endDate } } },
          { $group: { _id: null, totalCount: { $sum: { $size: "$orderDetails" } } } },
          { $project: { totalCount: 1, _id: 0 } },
        ];
        const results = await AtlasOrder.aggregate(pipeline);
        reply.send(results[0] || { totalCount: 0 });
      } catch (err) {
        console.error(err);
        reply.code(500).send({ error: "Failed to compute items sold range (atlas)" });
      }
    });

    app.get("/atlas/date/:id/:page", async (request: any, reply: any) => {
      try {
        if (request.params.id === "all") {
          const totalCount = await AtlasOrder.countDocuments({});
          const order = await AtlasOrder.find({}).sort({ createdAt: -1 }).limit(10).skip((request.params.page - 1) * 10);
          return reply.send({ order, totalCount });
        }
        const targetDate = new Date(request.params.id);
        const formatedDate = formateDate(targetDate);
        const totalCount = await AtlasOrder.countDocuments({
          createdAt: { $gt: formatedDate.startDate, $lt: formatedDate.endDate },
        });
        const order = await AtlasOrder.find({
          createdAt: { $gt: formatedDate.startDate, $lt: formatedDate.endDate },
        })
          .sort({ createdAt: -1 })
          .limit(10)
          .skip((request.params.page - 1) * 10);
        reply.send({ order, totalCount });
      } catch (err) {
        console.log(err);
      }
    });

    app.get("/atlas/total-items-sold/:id", async (request: any, reply: any) => {
      try {
        const targetDate = new Date(request.params.id);
        const formatedDate = formateDate(targetDate);
        const customAggregate: any = [
          { $group: { _id: null, totalCount: { $sum: { $size: "$orderDetails" } } } },
          { $project: { totalCount: 1, _id: 0 } },
        ];
        if (request.params.id !== "all") {
          customAggregate.unshift({ $match: { createdAt: { $gt: formatedDate.startDate, $lt: formatedDate.endDate } } });
        }
        const finalData = await AtlasOrder.aggregate(customAggregate);
        reply.send(finalData[0]);
      } catch (err) {
        console.log(err);
      }
    });

    app.get("/atlas/sales-by-product", async (request: any, reply: any) => {
      try {
        const { date, category } = request.query as { date?: string; category?: string };
        const pipeline: any[] = [];
        if (date && date !== "all") {
          const targetDate = new Date(date);
          const { startDate, endDate } = formateDate(targetDate);
          pipeline.push({ $match: { createdAt: { $gt: startDate, $lt: endDate } } });
        }
        pipeline.push({ $unwind: "$orderDetails" });
        if (category) pipeline.push({ $match: { "orderDetails.itemCategory": category } });
        pipeline.push({
          $group: {
            _id: "$orderDetails.itemName",
            category: { $first: "$orderDetails.itemCategory" },
            totalQuantity: { $sum: "$orderDetails.itemQuantity" },
            totalSales: { $sum: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } },
            lastSoldAt: { $max: "$createdAt" },
          },
        });
        // Sort by units sold, high to low
        pipeline.push({ $sort: { totalQuantity: -1 } });
        const results = await AtlasOrder.aggregate(pipeline);
        reply.send(results);
      } catch (err) {
        console.error(err);
        reply.code(500).send({ error: "Failed to compute sales by product (atlas)" });
      }
    });

    app.post("/atlas/auth/register", async (request: any, reply: any) => {
      try {
        if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
        const exists = await AtlasUser.findOne({ email: request.body.email });
        if (exists) return reply.send({ msg: "Email already registered" });
        const newUser = await AtlasUser.create(request.body);
        reply.send(newUser);
      } catch (err) {
        console.log(err);
      }
    });

    app.post("/atlas/auth/login", async (request: any, reply: any) => {
      try {
        const emailFound = await AtlasUser.findOne({ email: request.body.email });
        if (!emailFound) return reply.send({ msg: "Email not found" });
        if (request.body.password === emailFound.password) {
          reply.send({ id: emailFound._id, name: emailFound.name });
        }
      } catch (err) {
        console.log(err);
      }
    });

    app.post("/atlas/add-order", async (request: any, reply: any) => {
      try {
        if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
        const { serverName, tableNo, order } = request.body;
        const onumber = await atlasLatestRecord();
        const orderNumber = onumber.length ? onumber[0]?.orderNumber + 1 : 1;
        const todayKey = new Date().toISOString().slice(0, 10);
        const daily = await AtlasDailyCounter.findOneAndUpdate(
          { date: todayKey },
          { $inc: { seq: 1 }, $setOnInsert: { date: todayKey } },
          { new: true, upsert: true }
        );
        const newOrder = new AtlasOrder();
        newOrder.serverName = serverName;
        newOrder.tableNo = tableNo;
        newOrder.orderNumber = orderNumber;
        newOrder.dailyOrderNumber = daily?.seq || 1;
        newOrder.dailyOrderDate = todayKey;
        let finalOrder: any = [];
        for (let i = 0; i < order.length; i++) {
          let eachOrder = order[i].itemData;
          let orderObj = {
            itemName: eachOrder.label,
            itemValue: eachOrder.value,
            itemCategory: eachOrder.category,
            itemPrice: eachOrder.price,
            itemQuantity: order[i].itemQuantity,
            itemSize: order[i].size,
          };
          finalOrder.push(orderObj);
        }
        newOrder.orderDetails = finalOrder;
        const orderCreated = await newOrder.save();
        reply.send(orderCreated);
      } catch (err) {
        console.log(err);
      }
    });

    // ===================== MENU (Atlas) =====================
    if (AtlasMenuItem) {
      app.get("/atlas/menu", async (request: any, reply: any) => {
        try {
          const items = await AtlasMenuItem.find({}).sort({ category: 1, sortOrder: 1, label: 1 });
          reply.send(items);
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to fetch menu (atlas)" });
        }
      });

      app.get("/atlas/menu/categories", async (request: any, reply: any) => {
        try {
          const [defined, fromItems] = await Promise.all([
            AtlasCategory ? AtlasCategory.find({}).sort({ sortOrder: 1, label: 1 }).select("label") : [],
            AtlasMenuItem.distinct("category"),
          ]);
          const definedLabels = (defined || []).map((c: any) => c.label);
          const extra = (fromItems || []).filter((c: string) => !definedLabels.includes(c));
          reply.send([...definedLabels, ...extra.sort()]);
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to fetch categories (atlas)" });
        }
      });

      app.post("/atlas/menu", async (request: any, reply: any) => {
        try {
          const { label, value, price, category, sortOrder } = request.body || {};
          if (!label || !value || price == null || !category) {
            return reply.code(400).send({ error: "label, value, price, and category are required" });
          }
          const cat = String(category);
          let finalSort = sortOrder != null ? Number(sortOrder) : null;
          if (finalSort === null || Number.isNaN(finalSort)) {
            const maxRow = await AtlasMenuItem.findOne({ category: cat }).sort({ sortOrder: -1 }).select("sortOrder").lean();
            finalSort = (maxRow?.sortOrder ?? -1) + 1;
          } else {
            const dup = await AtlasMenuItem.findOne({ category: cat, sortOrder: finalSort }).lean();
            if (dup) {
              const maxRow = await AtlasMenuItem.findOne({ category: cat }).sort({ sortOrder: -1 }).select("sortOrder").lean();
              await AtlasMenuItem.updateOne({ _id: dup._id }, { $set: { sortOrder: (maxRow?.sortOrder ?? 0) + 1 } });
            }
          }
          const created = await AtlasMenuItem.create({ label, value, price, category: cat, sortOrder: finalSort });
          reply.send(created);
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to create menu item (atlas)" });
        }
      });

      app.put("/atlas/menu/:id", async (request: any, reply: any) => {
        try {
          const { id } = request.params;
          const { label, value, price, category, sortOrder } = request.body || {};
          const current = await AtlasMenuItem.findById(id);
          if (!current) return reply.code(404).send({ error: "Menu item not found" });

          const update: any = {};
          if (label != null) update.label = label;
          if (value != null) update.value = value;
          if (price != null) update.price = price;

          const newCat = category != null ? String(category) : null;
          const catAfter = newCat ?? String(current.category);
          const catChanged = newCat != null && newCat !== String(current.category);
          if (newCat != null) update.category = newCat;

          if (sortOrder != null) {
            const next = Number(sortOrder);
            const old = current.sortOrder ?? 0;
            if (!catChanged) {
              if (next !== old) {
                const other = await AtlasMenuItem.findOne({
                  category: String(current.category),
                  sortOrder: next,
                  _id: { $ne: id },
                });
                if (other) {
                  await AtlasMenuItem.findByIdAndUpdate(other._id, { sortOrder: old });
                }
                update.sortOrder = next;
              }
            } else {
              const other = await AtlasMenuItem.findOne({ category: catAfter, sortOrder: next, _id: { $ne: id } });
              if (other) {
                const maxRow = await AtlasMenuItem.findOne({ category: catAfter, _id: { $ne: id } })
                  .sort({ sortOrder: -1 })
                  .select("sortOrder")
                  .lean();
                await AtlasMenuItem.findByIdAndUpdate(other._id, { sortOrder: (maxRow?.sortOrder ?? 0) + 1 });
              }
              update.sortOrder = next;
            }
          } else if (catChanged) {
            const maxRow = await AtlasMenuItem.findOne({ category: catAfter, _id: { $ne: id } })
              .sort({ sortOrder: -1 })
              .select("sortOrder")
              .lean();
            update.sortOrder = (maxRow?.sortOrder ?? -1) + 1;
          }

          const updated = await AtlasMenuItem.findByIdAndUpdate(id, update, { new: true });
          if (!updated) return reply.code(404).send({ error: "Menu item not found" });
          reply.send(updated);
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to update menu item (atlas)" });
        }
      });

      app.delete("/atlas/menu/:id", async (request: any, reply: any) => {
        try {
          const { id } = request.params;
          const deleted = await AtlasMenuItem.findByIdAndDelete(id);
          if (!deleted) return reply.code(404).send({ error: "Menu item not found" });
          reply.send({ ok: true });
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to delete menu item (atlas)" });
        }
      });

      app.post("/atlas/seed-menu", async (request: any, reply: any) => {
        try {
          const items = request.body?.items;
          if (!Array.isArray(items) || items.length === 0) {
            return reply.code(400).send({ error: "Body must contain an array 'items'" });
          }
          await AtlasMenuItem.deleteMany({});
          const perCatIndex: Record<string, number> = {};
          const enriched = (items as any[]).map((raw) => {
            const c = String(raw.category ?? "");
            let so = raw.sortOrder;
            if (so == null || so === "") {
              perCatIndex[c] = (perCatIndex[c] ?? -1) + 1;
              so = perCatIndex[c];
            }
            return { ...raw, category: c, sortOrder: Number(so) };
          });
          const created = await AtlasMenuItem.insertMany(enriched);
          reply.send({ ok: true, count: created.length });
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to seed menu (atlas)" });
        }
      });
    }

    if (AtlasCategory) {
      app.get("/atlas/categories", async (request: any, reply: any) => {
        try {
          const list = await AtlasCategory.find({}).sort({ sortOrder: 1, label: 1 });
          reply.send(list);
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to fetch categories (atlas)" });
        }
      });
      app.post("/atlas/categories", async (request: any, reply: any) => {
        try {
          const { label, sortOrder } = request.body || {};
          if (!label || typeof label !== "string" || !label.trim()) {
            return reply.code(400).send({ error: "label is required" });
          }
          const nextOrder = sortOrder != null ? Number(sortOrder) : 0;
          const dup = await AtlasCategory.findOne({ sortOrder: nextOrder }).select("label").lean();
          if (dup) {
            const maxRow = await AtlasCategory.findOne().sort({ sortOrder: -1 }).select("sortOrder").lean();
            const bumpTo = (maxRow?.sortOrder ?? 0) + 1;
            await AtlasCategory.updateOne({ _id: dup._id }, { $set: { sortOrder: bumpTo } });
          }
          const created = await AtlasCategory.create({
            label: label.trim(),
            sortOrder: nextOrder,
          });
          reply.send(created);
        } catch (err: any) {
          if (err?.code === 11000) return reply.code(400).send({ error: "Category already exists" });
          console.error(err);
          reply.code(500).send({ error: "Failed to create category (atlas)" });
        }
      });
      app.put("/atlas/categories/:id", async (request: any, reply: any) => {
        try {
          const { id } = request.params;
          const { label, sortOrder } = request.body || {};
          const current = await AtlasCategory.findById(id);
          if (!current) return reply.code(404).send({ error: "Category not found" });

          const update: any = {};
          if (label != null) update.label = String(label).trim();

          let swappedOtherId: string | null = null;
          if (sortOrder != null) {
            const nextOrder = Number(sortOrder);
            const oldOrder = current.sortOrder ?? 0;
            if (nextOrder !== oldOrder) {
              const other = await AtlasCategory.findOne({ sortOrder: nextOrder, _id: { $ne: id } });
              if (other) {
                await AtlasCategory.findByIdAndUpdate(other._id, { sortOrder: oldOrder });
                swappedOtherId = String(other._id);
              }
              update.sortOrder = nextOrder;
            }
          }

          const updated = await AtlasCategory.findByIdAndUpdate(id, update, { new: true });
          if (!updated) return reply.code(404).send({ error: "Category not found" });
          reply.send(updated);
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to update category (atlas)" });
        }
      });
      app.delete("/atlas/categories/:id", async (request: any, reply: any) => {
        try {
          const { id } = request.params;
          const deleted = await AtlasCategory.findByIdAndDelete(id);
          if (!deleted) return reply.code(404).send({ error: "Category not found" });
          reply.send({ ok: true });
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to delete category (atlas)" });
        }
      });
      app.post("/atlas/seed-categories", async (request: any, reply: any) => {
        try {
          const list = request.body?.categories;
          if (!Array.isArray(list) || list.length === 0) {
            return reply.code(400).send({ error: "Body must contain an array 'categories'" });
          }
          const toInsert = list.map((c: any, index: number) => ({
            label: String(c?.label ?? "").trim(),
            sortOrder: c?.sortOrder != null ? Number(c.sortOrder) : index,
          })).filter((c: any) => c.label);
          await AtlasCategory.deleteMany({});
          const created = await AtlasCategory.insertMany(toInsert);
          reply.send({ ok: true, count: created.length });
        } catch (err) {
          console.error(err);
          reply.code(500).send({ error: "Failed to seed categories (atlas)" });
        }
      });
    }

    // Sales by Product between two dates - Atlas
    app.get("/atlas/sales-by-product-range", async (request: any, reply: any) => {
      try {
        const { start, end, category } = request.query as { start?: string; end?: string; category?: string };
        if (!start || !end) return reply.code(400).send({ error: "start and end are required" });
        const startBounds = formateDate(new Date(start));
        const endBounds = formateDate(new Date(end));

        const pipeline: any[] = [
          { $match: { createdAt: { $gt: startBounds.startDate, $lt: endBounds.endDate } } },
          { $unwind: "$orderDetails" },
        ];
        if (category) pipeline.push({ $match: { "orderDetails.itemCategory": category } });
        pipeline.push({
          $group: {
            _id: "$orderDetails.itemName",
            category: { $first: "$orderDetails.itemCategory" },
            totalQuantity: { $sum: "$orderDetails.itemQuantity" },
            totalSales: { $sum: { $multiply: ["$orderDetails.itemPrice", "$orderDetails.itemQuantity"] } },
            lastSoldAt: { $max: "$createdAt" },
          },
        });
        // Sort by units sold, high to low
        pipeline.push({ $sort: { totalQuantity: -1 } });
        const results = await AtlasOrder.aggregate(pipeline);
        reply.send(results);
      } catch (err) {
        console.error(err);
        reply.code(500).send({ error: "Failed to compute sales by product range (atlas)" });
      }
    });
  }

  app.post("/auth/register", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const exists = await users.findOne({ email: request.body.email });
      if (exists) return reply.send({ msg: "Email already registered" });
      const newUser = await users.create(request.body);
      atlasMirror("create user", () => AtlasUser.create(request.body));
      reply.send(newUser);
    } catch (err) {
      console.log(err);
    }
  });

  app.post("/auth/login", async (request: any, reply: any) => {
    try {
      const emailFound = await users.findOne({ email: request.body.email });
      if (!emailFound) return reply.send({ msg: "Email not found" });
      if (request.body.password === emailFound.password) {
        reply.send({
          id: emailFound._id,
          name: emailFound.name,
        });
      }
    } catch (err) {
      console.log(err);
    }
  });

  app.post("/add-order", async (request: any, reply: any) => {
    try {
      if (IS_REMOTE) return reply.code(405).send({ error: "Read-only server" });
      const { serverName, tableNo, order } = request.body;
      const onumber = await latestRecord();
      const orderNumber = onumber.length ? onumber[0]?.orderNumber + 1 : 1;
      const todayKey = new Date().toISOString().slice(0, 10);
      const daily = await DailyCounter.findOneAndUpdate(
        { date: todayKey },
        { $inc: { seq: 1 }, $setOnInsert: { date: todayKey } },
        { new: true, upsert: true }
      );
      const newOrder = new orderDB();
      newOrder.serverName = serverName;
      newOrder.tableNo = tableNo;
      newOrder.orderNumber = orderNumber;
      newOrder.dailyOrderNumber = daily?.seq || 1;
      newOrder.dailyOrderDate = todayKey;
      let finalOrder: any = [];
      for (let i = 0; i < order.length; i++) {
        let eachOrder = order[i].itemData;
        let orderObj = {
          itemName: eachOrder.label,
          itemValue: eachOrder.value,
          itemCategory: eachOrder.category,
          itemPrice: eachOrder.price,
          itemQuantity: order[i].itemQuantity,
          itemSize: order[i].size,
        };
        finalOrder.push(orderObj);
      }
      newOrder.orderDetails = finalOrder;
      const orderCreated = await newOrder.save();
      reply.send(orderCreated);
      atlasMirror("create order", () =>
        AtlasOrder.create({
          serverName,
          tableNo,
          orderNumber,
          dailyOrderNumber: newOrder.dailyOrderNumber,
          dailyOrderDate: newOrder.dailyOrderDate,
          orderDetails: finalOrder,
        })
      );
    } catch (err) {
      console.log(err);
    }
  });

  try {



    const PORT = process.env.PORT || 5003;
    const HOST = process.env.RENDER ? "0.0.0.0" : "localhost";

    await app.listen({ port: PORT, host: HOST });
    console.log(`🚀 Server running on http://${HOST}:${PORT}`);
  } catch (err) {
    console.error("❌ Server failed to start:", err);
    process.exit(1);
  }
}

start();
