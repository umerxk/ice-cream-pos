import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API_BASE } from "./api";
import { useMenu } from "./MenuContext";
import type { MenuItem } from "./MenuContext";
import { wholeMenu as staticWholeMenu, categories as staticCategories } from "./Menu";
import { getCategoryIcon, getCategoryDisplayName } from "./adminMenuIcons";
import {
  Layout,
  Table,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Modal,
  message,
  Typography,
  Card,
  Row,
  Col,
  Empty,
  Dropdown,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ArrowLeftOutlined,
  SettingOutlined,
  DownOutlined,
} from "@ant-design/icons";

const { Header, Content } = Layout;
const { Title, Text } = Typography;

export type CategoryRecord = { _id: string; label: string; sortOrder?: number };

function nextSortOrderForCategory(items: MenuItem[], categoryLabel: string) {
  const key = categoryLabel.toLowerCase();
  let max = -1;
  for (const i of items) {
    if (i.category.toLowerCase() === key) max = Math.max(max, i.sortOrder ?? 0);
  }
  return max + 1;
}

export default function AdminMenu() {
  const { refetch } = useMenu();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [categoriesList, setCategoriesList] = useState<CategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [addWithCategoryLock, setAddWithCategoryLock] = useState<string | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryRecord | null>(null);
  const [form] = Form.useForm();
  const [categoryForm] = Form.useForm();
  const [seedLoading, setSeedLoading] = useState(false);
  const [seedCategoriesLoading, setSeedCategoriesLoading] = useState(false);

  const loadItems = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get<MenuItem[]>(`${API_BASE}/menu`);
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      message.error("Failed to load menu");
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  const loadCategories = async () => {
    setCategoriesLoading(true);
    try {
      const { data } = await axios.get<CategoryRecord[]>(`${API_BASE}/categories`);
      setCategoriesList(Array.isArray(data) ? data : []);
    } catch (err) {
      setCategoriesList([]);
    } finally {
      setCategoriesLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
    loadCategories();
  }, []);

  const fromItems = Array.from(new Set(items.map((i) => i.category))).sort();
  const categoryOptions = [
    ...categoriesList.map((c) => ({ label: c.label, value: c.label })),
    ...fromItems.filter((c) => !categoriesList.some((d) => d.label === c)).map((c) => ({ label: c, value: c })),
  ];
  const categoryOptionsDedup = categoryOptions.filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i);

  const categoriesForCards = (() => {
    const fromDefined = categoriesList.map((c) => ({ label: c.label, sortOrder: c.sortOrder ?? 999 }));
    const fromItemsOnly = fromItems
      .filter((f) => !categoriesList.some((c) => c.label.toLowerCase() === f.toLowerCase()))
      .map((label) => ({ label, sortOrder: 999 }));
    const merged = [...fromDefined, ...fromItemsOnly].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    const seenLower = new Set<string>();
    const deduped = merged.filter(({ label }) => {
      const key = label.toLowerCase();
      if (seenLower.has(key)) return false;
      seenLower.add(key);
      return true;
    });
    return deduped.map(({ label }) => ({
      label,
      count: items.filter((i) => i.category.toLowerCase() === label.toLowerCase()).length,
    }));
  })();

  const itemsInSelectedCategory = selectedCategory
    ? [...items.filter((i) => i.category.toLowerCase() === selectedCategory.toLowerCase())].sort((a, b) => {
        // Match the POS sort: 0 / unset = "no preference" → end (alphabetized); non-zero = priority.
        const ao = a.sortOrder ?? 0;
        const bo = b.sortOrder ?? 0;
        if (ao > 0 && bo > 0) return ao - bo;
        if (ao > 0) return -1;
        if (bo > 0) return 1;
        return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
      })
    : [];

  const openAdd = (lockCategory?: string) => {
    setEditingItem(null);
    setAddWithCategoryLock(lockCategory ?? null);
    form.resetFields();
    if (lockCategory) {
      form.setFieldsValue({
        category: [lockCategory],
        sortOrder: nextSortOrderForCategory(items, lockCategory),
      });
    }
    setModalOpen(true);
  };

  const openEdit = (record: MenuItem) => {
    setEditingItem(record);
    setAddWithCategoryLock(selectedCategory);
    form.setFieldsValue({
      label: record.label,
      price: typeof record.price === "object" ? (record.price?.large ?? record.price?.small) : record.price,
      category: [record.category],
      sortOrder: record.sortOrder ?? 0,
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const { label, price, category, sortOrder } = values;
      const categoryStr = Array.isArray(category) ? category[0] : category;
      let valueToSend: string =
        (editingItem as any)?.value ||
        (() => {
          const base = String(label || "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "item";
          return `${base}-${Date.now()}`;
        })();
      if (editingItem?._id) {
        await axios.put(`${API_BASE}/menu/${editingItem._id}`, {
          label,
          value: valueToSend,
          price: Number(price),
          category: categoryStr,
          sortOrder: sortOrder != null ? Number(sortOrder) : 0,
        });
        message.success("Item updated");
      } else {
        await axios.post(`${API_BASE}/menu`, {
          label,
          value: valueToSend,
          price: Number(price),
          category: categoryStr,
          sortOrder: sortOrder != null ? Number(sortOrder) : undefined,
        });
        message.success("Item added");
      }
      setModalOpen(false);
      setAddWithCategoryLock(null);
      loadItems();
      refetch();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err?.response?.data?.error || "Request failed");
    }
  };

  const handleDelete = (record: MenuItem) => {
    if (!record._id) return;
    Modal.confirm({
      title: "Delete menu item?",
      content: `Remove "${record.label}" from the menu?`,
      okText: "Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        try {
          await axios.delete(`${API_BASE}/menu/${record._id}`);
          message.success("Item deleted");
          loadItems();
          refetch();
        } catch {
          message.error("Failed to delete");
        }
      },
    });
  };

  const handleSeedFromStatic = async () => {
    setSeedLoading(true);
    try {
      const payload = (staticWholeMenu as MenuItem[]).map(({ label, value, price, category }) => ({
        label,
        value,
        price,
        category,
      }));
      await axios.post(`${API_BASE}/seed-menu`, { items: payload });
      message.success(`Imported ${payload.length} items`);
      loadItems();
      refetch();
    } catch {
      message.error("Failed to import menu");
    } finally {
      setSeedLoading(false);
    }
  };

  const openAddCategory = () => {
    setEditingCategory(null);
    categoryForm.resetFields();
    setCategoryModalOpen(true);
  };

  const openEditCategory = (record: CategoryRecord) => {
    setEditingCategory(record);
    categoryForm.setFieldsValue({ label: record.label, sortOrder: record.sortOrder ?? 0 });
    setCategoryModalOpen(true);
  };

  const handleCategorySubmit = async () => {
    try {
      const { label, sortOrder } = await categoryForm.validateFields();
      if (editingCategory?._id) {
        await axios.put(`${API_BASE}/categories/${editingCategory._id}`, {
          label: label.trim(),
          sortOrder: sortOrder != null ? Number(sortOrder) : 0,
        });
        message.success("Category updated");
      } else {
        await axios.post(`${API_BASE}/categories`, {
          label: label.trim(),
          sortOrder: sortOrder != null ? Number(sortOrder) : 0,
        });
        message.success("Category added");
      }
      setCategoryModalOpen(false);
      loadCategories();
      refetch();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err?.response?.data?.error || "Request failed");
    }
  };

  const handleSeedCategories = async () => {
    setSeedCategoriesLoading(true);
    try {
      const payload = (staticCategories as { label: string }[]).map((c, i) => ({ label: c.label, sortOrder: i }));
      await axios.post(`${API_BASE}/seed-categories`, { categories: payload });
      message.success(`Imported ${payload.length} categories`);
      loadCategories();
      refetch();
    } catch (err: any) {
      message.error(err?.response?.data?.error || "Failed to import categories");
    } finally {
      setSeedCategoriesLoading(false);
    }
  };

  const handleCategoryDelete = (record: CategoryRecord) => {
    Modal.confirm({
      title: "Delete category?",
      content: `Remove "${record.label}"? Items in this category will keep the name.`,
      okText: "Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        try {
          await axios.delete(`${API_BASE}/categories/${record._id}`);
          message.success("Category deleted");
          loadCategories();
          refetch();
        } catch {
          message.error("Failed to delete");
        }
      },
    });
  };

  const categoryLocked = addWithCategoryLock != null;

  return (
    <div style={{ position: "fixed", inset: 0, width: "100vw", margin: 0, padding: 0, overflow: "auto", background: "#f5f6f8" }}>
      <Layout style={{ minHeight: "100%", background: "transparent", margin: 0, padding: 0 }}>
        <Header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 20px",
            margin: 0,
            background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)",
            boxShadow: "0 2px 12px rgba(0,0,0,0.15)",
          }}
        >
        <Space size="middle">
          {selectedCategory ? (
            <Button
              type="text"
              icon={<ArrowLeftOutlined />}
              onClick={() => setSelectedCategory(null)}
              style={{ color: "#fff", fontSize: 16 }}
            >
              Back
            </Button>
          ) : (
            <Link to="/" style={{ color: "rgba(255,255,255,0.85)", display: "flex", alignItems: "center", gap: 8 }}>
              <ArrowLeftOutlined /> Back
            </Link>
          )}
          <Title level={4} style={{ margin: 0, color: "#fff", fontWeight: 600 }}>
            {selectedCategory
              ? getCategoryDisplayName(selectedCategory)
              : "Menu Admin"}
          </Title>
        </Space>
        {!selectedCategory && (
          <Dropdown
            menu={{
              items: [
                { key: "add-cat", icon: <PlusOutlined />, label: "Add category", onClick: openAddCategory },
                // { key: "import-cat", label: "Import default categories", onClick: handleSeedCategories, disabled: seedCategoriesLoading },
                { type: "divider" },
                // { key: "import-menu", label: "Import full menu (one-time)", onClick: handleSeedFromStatic, disabled: seedLoading },
              ],
            }}
          >
            <Button icon={<SettingOutlined />} type="text" style={{ color: "#fff" }}>
              Settings <DownOutlined />
            </Button>
          </Dropdown>
        )}
      </Header>

        <Content style={{ padding: 24, maxWidth: 1200, margin: "0 auto", width: "100%" }}>
        {!selectedCategory ? (
          <>
            <div style={{ marginBottom: 24, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
              <Text type="secondary" style={{ fontSize: 15 }}>
                Click a category to view and manage its menu items.
              </Text>
              <Space wrap size="middle">
                <Button type="primary" icon={<PlusOutlined />} onClick={openAddCategory} size="large">
                  Add category
                </Button>
                {/* <Button loading={seedCategoriesLoading} onClick={handleSeedCategories} size="large">
                  Seed categories
                </Button> */}
                {/* <Button loading={seedLoading} onClick={handleSeedFromStatic} size="large">
                  Seed menu
                </Button> */}
              </Space>
            </div>

            {categoriesLoading ? (
              <div style={{ textAlign: "center", padding: 48 }}>
                <Typography.Text type="secondary">Loading categories…</Typography.Text>
              </div>
            ) : categoriesForCards.length === 0 ? (
              <Card style={{ borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="No categories yet"
                  style={{ padding: "48px 0" }}
                >
                  <Space>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openAddCategory}>
                      Add category
                    </Button>
                    {/* <Button loading={seedCategoriesLoading} onClick={handleSeedCategories}>
                      Import default categories
                    </Button> */}
                  </Space>
                </Empty>
              </Card>
            ) : (
              <Row gutter={[20, 20]}>
                {categoriesForCards.map(({ label, count }) => {
                  const catRecord = categoriesList.find(
                    (c) => (c.label || "").toLowerCase() === label.toLowerCase()
                  );
                  return (
                    <Col xs={24} sm={12} md={8} lg={6} key={label}>
                      <Card
                        hoverable
                        onClick={() => setSelectedCategory(label)}
                        style={{
                          borderRadius: 16,
                          overflow: "hidden",
                          boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                          transition: "transform 0.2s, box-shadow 0.2s",
                          border: "none",
                          position: "relative",
                        }}
                        bodyStyle={{ padding: 24 }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = "translateY(-4px)";
                          e.currentTarget.style.boxShadow = "0 12px 24px rgba(0,0,0,0.12)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = "translateY(0)";
                          e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.08)";
                        }}
                      >
                        {catRecord && (
                          <div
                            style={{
                              position: "absolute",
                              top: 8,
                              right: 8,
                              display: "flex",
                              gap: 4,
                            }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              size="small"
                              type="text"
                              icon={<EditOutlined />}
                              onClick={() => openEditCategory(catRecord)}
                            />
                            <Button
                              size="small"
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              onClick={() => handleCategoryDelete(catRecord)}
                            />
                          </div>
                        )}
                        <div style={{ textAlign: "center" }}>
                          <div
                            style={{
                              width: 72,
                              height: 72,
                              margin: "0 auto 16px",
                              borderRadius: 16,
                              overflow: "hidden",
                              background: "#f0f2f5",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <img
                              src={getCategoryIcon(label)}
                              alt=""
                              style={{ width: 48, height: 48, objectFit: "contain" }}
                            />
                          </div>
                          <Title level={5} style={{ margin: "0 0 4px", fontWeight: 600 }}>
                            {getCategoryDisplayName(label)}
                          </Title>
                          <Text type="secondary" style={{ fontSize: 13 }}>
                            {count} item{count !== 1 ? "s" : ""}
                          </Text>
                        </div>
                      </Card>
                    </Col>
                  );
                })}
              </Row>
            )}
          </>
        ) : (
          <>
            <div style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 12 }}>
              <Button
                type="default"
                icon={<ArrowLeftOutlined />}
                onClick={() => setSelectedCategory(null)}
                size="large"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                Back to categories
              </Button>
            </div>
            <div style={{ marginBottom: 24, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
              <Text type="secondary">
                {itemsInSelectedCategory.length} item{itemsInSelectedCategory.length !== 1 ? "s" : ""} in this category
              </Text>
              <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => openAdd(selectedCategory)}>
                Add menu item
              </Button>
            </div>

            {loading ? (
              <div style={{ textAlign: "center", padding: 48 }}>
                <Typography.Text type="secondary">Loading items…</Typography.Text>
              </div>
            ) : itemsInSelectedCategory.length === 0 ? (
              <Card style={{ borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="No items in this category"
                  style={{ padding: "48px 0" }}
                >
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => openAdd(selectedCategory)}>
                    Add first item
                  </Button>
                </Empty>
              </Card>
            ) : (
              <Card style={{ borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.06)", overflow: "auto" }}>
                <Table
                  size="middle"
                  rowKey={(r) => r._id || r.value}
                  dataSource={itemsInSelectedCategory}
                  pagination={false}
                  scroll={{ x: 640 }}
                  columns={[
                    {
                      title: "Item",
                      dataIndex: "label",
                      key: "label",
                      width: 160,
                      render: (label: string) => <Text strong>{label}</Text>,
                    },
                    {
                      title: "Order",
                      dataIndex: "sortOrder",
                      key: "sortOrder",
                      width: 72,
                      render: (n: number | undefined) => (n != null ? n : 0),
                    },
                    {
                      title: "Value",
                      dataIndex: "value",
                      key: "value",
                      width: 140,
                      ellipsis: true,
                    },
                    {
                      title: "Price",
                      key: "price",
                      width: 140,
                      render: (_: any, r: MenuItem) =>
                        typeof r.price === "object"
                          ? `Small: ${r.price?.small ?? "-"} / Large: ${r.price?.large ?? "-"}`
                          : `${r.price} PKR`,
                    },
                    {
                      title: "Actions",
                      key: "actions",
                      width: 160,
                      fixed: "right" as const,
                      render: (_: any, record: MenuItem) => (
                        <Space size="small">
                          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)}>
                            Edit
                          </Button>
                          <Button
                            type="link"
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => handleDelete(record)}
                          >
                            Delete
                          </Button>
                        </Space>
                      ),
                    },
                  ]}
                />
              </Card>
            )}
          </>
        )}
      </Content>

      <Modal
        title={editingItem ? "Edit menu item" : "Add menu item"}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => {
          setModalOpen(false);
          setAddWithCategoryLock(null);
        }}
        okText={editingItem ? "Update" : "Add"}
        width={440}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="label" label="Display name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Vanilla Large Shake" />
          </Form.Item>
          <Form.Item name="price" label="Price (PKR)" rules={[{ required: true }]}>
            <InputNumber min={0} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="category" label="Category" rules={[{ required: true }]}>
            <Select
              placeholder="Select or type category"
              options={categoryOptionsDedup}
              showSearch
              optionFilterProp="label"
              dropdownStyle={{ maxHeight: 200 }}
              allowClear={!categoryLocked}
              mode="tags"
              maxTagCount={1}
              disabled={categoryLocked}
            />
          </Form.Item>
          <Form.Item
            name="sortOrder"
            label="Display order (within category)"
            initialValue={0}
            extra={
              editingItem
                ? "Lower numbers appear first (1 before 2 before 3). Use 0 to leave it unprioritised — those items show after all numbered ones, alphabetised. If this number is already used in this category, the two items swap."
                : "Lower numbers appear first in the POS (1, 2, 3…). Use 0 for no preference — unprioritised items show after numbered ones, alphabetised."
            }
            rules={[
              {
                validator: async (_, value) => {
                  const n = value !== undefined && value !== null && value !== "" ? Number(value) : 0;
                  if (Number.isNaN(n)) throw new Error("Enter a valid number");
                },
              },
            ]}
          >
            <InputNumber min={0} step={1} precision={0} style={{ width: "100%" }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={editingCategory ? "Edit category" : "Add category"}
        open={categoryModalOpen}
        onOk={handleCategorySubmit}
        onCancel={() => setCategoryModalOpen(false)}
        okText={editingCategory ? "Update" : "Add"}
        width={400}
      >
        <Form form={categoryForm} layout="vertical">
          <Form.Item name="label" label="Category name" rules={[{ required: true }]}>
            <Input placeholder="e.g. smoothies" />
          </Form.Item>
          <Form.Item
            name="sortOrder"
            label="Display order (lower = first)"
            initialValue={0}
            extra={
              editingCategory
                ? "If this number is already taken, the two categories swap positions."
                : "If this number is already taken, the existing category moves to the end of the order list."
            }
            rules={[
              {
                validator: async (_, value) => {
                  const n = value !== undefined && value !== null && value !== "" ? Number(value) : 0;
                  if (Number.isNaN(n)) throw new Error("Enter a valid number");
                },
              },
            ]}
          >
            <InputNumber min={0} step={1} precision={0} style={{ width: "100%" }} />
          </Form.Item>
        </Form>
      </Modal>
      </Layout>
    </div>
  );
}
