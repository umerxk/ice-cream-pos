import { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMenu } from "./MenuContext";
import { Button } from "@mui/material";
import { servers, tableNo } from "./servers";
import { MinusCircleOutlined, PlusCircleOutlined, CarOutlined } from "@ant-design/icons";
import { Input, Card } from "antd";
import Bill from "./Bill";
import ItemDetails from "./BillDetails/ItemDetails/ItemDetails";
import OrderBy from "./crud/OrderBy";
import axios from "axios";
import Category from "./Category";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { getCategoryIcon, getCategoryDisplayName } from "./adminMenuIcons";
import billPrintCss from "./bill.css?raw";

const { Meta } = Card;

function waitForImages(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images);
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalHeight !== 0) return resolve();
          if (img.complete && img.naturalHeight === 0) return resolve(); // broken image — still print
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        })
    )
  ).then(() => undefined);
}
const { Search } = Input;
function Crud() {
  const { wholeMenu, categories, wholeMenuCategories } = useMenu();
  const userFields = {
    serverName: servers[0],
    tableNo: tableNo[0].value,
  };

  const [userData, setUserData] = useState<any>(userFields);
  const [submit, setSubmit] = useState(false);
  const [orderNumber, setOrderNumber] = useState(0);
  const [dailyOrderNumber, setDailyOrderNumber] = useState(0);
  const [text, setText] = useState("");
  const [myOrder, setMyOrder] = useState<any>([]);
  const [currentItem, setCurrentItem] = useState<any>("");
  const navigate = useNavigate();
  const { categoryName } = useParams<{ categoryName?: string }>();

  useEffect(() => {
    if (categoryName != null && categories.length > 0) {
      const decoded = decodeURIComponent(categoryName);
      const index = categories.findIndex((c) => (c.label || "").toLowerCase() === decoded.toLowerCase());
      setCurrentItem(index >= 0 ? index : "");
    } else {
      setCurrentItem("");
    }
  }, [categoryName, categories]);

  const handleSubmit = async (event: any) => {
    event.preventDefault();
    console.log("hello");
    const filteredData = getFilteredData(userData);

    axios
      .post("http://localhost:5003/add-order", filteredData)
      .then(() => console.log("Saved locally"))
      .catch(err => console.error("Local save failed:", err));

    setSubmit(true);
    setUserData(userFields);
    setCurrentItem("");
    await handlePrint();
    lorder();
    navigate("/");
  };

  useEffect(() => {
    lorder();
  }, []);

  const lorder = async () => {
    try {
      const { data } = await axios.get("http://localhost:5003/latest-order");
      const latest = Array.isArray(data) ? data[0] : undefined;
      setOrderNumber(latest?.orderNumber ?? 0);
      setDailyOrderNumber(latest?.dailyOrderNumber ?? 0);
    } catch (err) {
      console.error("Failed to fetch latest order:", err);
      setOrderNumber(0);
      setDailyOrderNumber(0);
    } finally {
      setMyOrder([]);
      setUserData(userFields);
    }
  };

  const getFilteredData = (_data: any) => {
    const order = myOrder.map((obj: any) => {
      const itemQuantity = obj.count;
      const size = "large";
      const itemData = {
        category: obj.category,
        label: obj.label,
        price: obj.price,
        value: obj.value,
      };
      return {
        itemData,
        itemQuantity,
        size,
      };
    });
    return {
      serverName: _data.serverName,
      tableNo: _data.tableNo,
      order,
    };
  };

  const handleForm = (value: string, name: string) => {
    setUserData({
      ...userData,
      [name]: value,
    });
  };

  const handlePrint = async () => {
    const billEl = document.getElementById("bill_");
    if (!billEl) return;

    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      iframe.remove();
      return;
    }

    const baseHref = new URL(import.meta.env.BASE_URL || "/", window.location.origin).href;
    const bodyHtml = billEl.innerHTML;

    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><base href="${baseHref}"/><style>${billPrintCss}</style></head><body>${bodyHtml}</body></html>`);
    doc.close();

    await waitForImages(doc);
    // One frame so layout/paint catches up before print (helps thermal printers / WebKit).
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

    let detached = false;
    const cleanup = () => {
      if (detached) return;
      detached = true;
      iframe.remove();
    };
    const fallbackTimer = window.setTimeout(cleanup, 60_000);
    win.addEventListener(
      "afterprint",
      () => {
        window.clearTimeout(fallbackTimer);
        cleanup();
      },
      { once: true }
    );

    win.focus();
    win.print();
  };

  const getPrice = (val: any, itemSize = "large") => {
    const x: any = wholeMenu.find((elx: any) => elx?.value === val)?.price;
    if (itemSize === "small") {
      return x?.small;
    }
    if (x?.large) return x?.large;
    return x;
  };

  const getGrandTotal = () => {
    let grandTotal = 0;
    for (const item of myOrder) {
      const itemTotal = item.price * item.count;
      grandTotal += itemTotal;
    }
    return grandTotal;
  };

  const onSearch = (value: string) => {
    setText(value);
  };

  const handleMenu = (action: string, data: any) => {
    if (action === "add") {
      const alreadyExist = myOrder.findIndex(
        (el: any) => el.label === data.label
      );
      if (alreadyExist > -1) {
        let newOrder = [...myOrder];
        const currentCount = Number(newOrder[alreadyExist].count) || 0;
        newOrder[alreadyExist].count = currentCount + 1;
        setMyOrder(newOrder);
        return;
      }
      setMyOrder([
        ...myOrder,
        {
          count: 1,
          label: data.label,
          value: data.value,
          category: data.category,
          price: data.price?.small ? data.price?.large : data.price,
        },
      ]);
    } else {
      const alreadyExist = myOrder.findIndex(
        (el: any) => el.label === data.label
      );
      if (alreadyExist === -1) return;

      let newOrder = [...myOrder];
      const currentCount = Number(newOrder[alreadyExist].count) || 0;

      // If this was the last one, remove the item entirely
      if (currentCount <= 1) {
        newOrder.splice(alreadyExist, 1);
      } else {
        newOrder[alreadyExist].count = currentCount - 1;
      }

      setMyOrder(newOrder);
    }
  };

  const incrementOrderItem = (label: string) => {
    setMyOrder((prev: any[]) => {
      const idx = prev.findIndex((row) => row.label === label);
      if (idx === -1) return prev;
      const next = [...prev];
      const currentCount = Number(next[idx].count) || 0;
      next[idx] = { ...next[idx], count: currentCount + 1 };
      return next;
    });
  };

  const decrementOrderItem = (label: string) => {
    setMyOrder((prev: any[]) => {
      const idx = prev.findIndex((row) => row.label === label);
      if (idx === -1) return prev;
      const next = [...prev];
      const currentCount = Number(next[idx].count) || 0;
      if (currentCount <= 1) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...next[idx], count: currentCount - 1 };
      }
      return next;
    });
  };

  const filtered: any = () => {
    if (!text) return wholeMenuCategories[currentItem];
    return wholeMenuCategories[currentItem]?.filter((el: any) =>
      el.label.toLowerCase().includes(text.toLocaleLowerCase())
    );
  };

  const handleItem = (value: any) => {
    const index = categories.findIndex((el) => el.label === value);
    setCurrentItem(index);
    navigate(`/category/${encodeURIComponent(value)}`, { replace: false });
  };

  const isCatSelected = useMemo(() => {
    return !!currentItem || currentItem === 0;
  }, [currentItem]);

  return (
    <div style={{ marginTop: 100, minHeight: "calc(100vh - 120px)", background: "#f5f6f8", padding: "24px 24px 80px" }}>
      {isCatSelected && (
        <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div
            onClick={() => { setCurrentItem(""); setText(""); navigate("/"); }}
            style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "#1890ff", fontWeight: 500 }}
          >
            <ArrowBackIcon style={{ fontSize: 24 }} />
            <span>Back to categories</span>
          </div>
          <Search
            placeholder="Search items..."
            onSearch={onSearch}
            style={{ width: 280 }}
            allowClear
          />
          <span style={{ color: "#666", fontSize: 15 }}>{getCategoryDisplayName(categories[currentItem]?.label)}</span>
        </div>
      )}

      <div style={{ display: "flex", gap: 28, alignItems: "flex-start", maxWidth: 1600, margin: "0 auto", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 400px", minWidth: 0 }}>
          <form id="order-form" onSubmit={handleSubmit} className="form">
            {currentItem === "" ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 20, justifyContent: "flex-start" }}>
                {categories.map((cat, index) => (
                  <Category onClick={() => handleItem(cat.label)} key={index} cat={cat} />
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
                {filtered()?.map((el: any, index: number) => (
                  <Card
                    key={index}
                    hoverable
                    style={{
                      width: 240,
                      borderRadius: 14,
                      border: "none",
                      boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
                      overflow: "hidden",
                    }}
                    cover={
                      <div style={{ height: 120, background: "#f8f9fa", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
                        {(el.category || "").toLowerCase() === "deliver" ? (
                          <CarOutlined style={{ fontSize: 56, color: "#1890ff" }} />
                        ) : (el.category || "").toLowerCase() === "fries" ? (
                          <span style={{ fontSize: 56 }} role="img" aria-label="fries">🍟</span>
                        ) : (
                          <img
                            alt=""
                            src={getCategoryIcon(el.category)}
                            style={{ maxHeight: 80, maxWidth: 80, objectFit: "contain" }}
                            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                          />
                        )}
                      </div>
                    }
                    actions={[
                      <MinusCircleOutlined key="minus" onClick={(ev) => { ev.stopPropagation(); handleMenu("minus", el); }} style={{ fontSize: 20 }} />,
                      <PlusCircleOutlined key="plus" onClick={(ev) => { ev.stopPropagation(); handleMenu("add", el); }} style={{ fontSize: 20 }} />,
                    ]}
                  >
                    <Meta
                      title={<span style={{ fontWeight: 600 }}>{el.label}</span>}
                      description={<span style={{ color: "#52c41a", fontWeight: 500 }}>{typeof el.price === "object" ? (el.price?.large ?? el.price?.small) : el.price} PKR</span>}
                    />
                  </Card>
                ))}
              </div>
            )}
            <Bill
              grandTotal={getGrandTotal()}
              getPrice={getPrice}
              userData={userData}
              orderNumber={orderNumber}
              myOrder={myOrder}
              dailyOrderNumber={dailyOrderNumber}
            />
          </form>
        </div>
        <div style={{ width: 460, flexShrink: 0, position: "sticky", top: 100 }}>
          <Card
            style={{ borderRadius: 14, boxShadow: "0 4px 20px rgba(0,0,0,0.08)", border: "none" }}
            bodyStyle={{ padding: "24px" }}
          >
            <OrderBy submit={submit} handleForm={handleForm} userData={userData} />
            <ItemDetails
              myOrder={myOrder}
              onIncrement={incrementOrderItem}
              onDecrement={decrementOrderItem}
            />
            <div style={{ marginTop: 24, display: "flex", justifyContent: "flex-end" }}>
              <Button
                type="submit"
                variant="contained"
                form="order-form"
                disabled={myOrder.length === 0}
                title={myOrder.length === 0 ? "Add items to your order first" : ""}
                style={{ height: 48, minWidth: 160, borderRadius: 10, fontWeight: 600, fontSize: 16 }}
              >
                Order Now
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default Crud;
