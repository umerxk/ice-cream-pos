import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import SearchServer from "./SearchServer";
import SearchDate from "./SearchDate";
import OrdersTable from "./OrdersTable";
import TopProductsTable from "./TopProducts/Table";
import SalesByProductFilters from "./SalesByProduct/Filters.tsx";
import SalesByProductTable from "./SalesByProduct/Table.tsx";
import { Button, Card, Col, Layout, Menu, Row, Typography } from "antd";

const { Sider, Content, Header } = Layout;

const OnlineDashboard = () => {
  
  const [text, setText] = useState("");
  const [dateData, setDateData] = useState<any>("");
  const [page, setPage] = useState(1);
  const [activeKey, setActiveKey] = useState("byDate");
  const [salesFilters, setSalesFilters] = useState<any>({});
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tab = params.get("activeTab");
    const validTabs = ["byDate", "byServer", "totalSales", "salesByProduct"];
    if (tab && validTabs.includes(tab)) setActiveKey(tab);
  }, [location.search]);

  const onChange = (event: any) => {
    setText(event.target.value);
  };

  const sendToParent = (e: any) => {
    setDateData(e);
  };

  const handlePage = (action: string) => {
    if (action === "next") {
      setPage(page + 1);
    } else {
      if(page > 1){
        setPage(page - 1);
      }
    }
  };

  const handleMenuSelect = ({ key }: any) => {
    setActiveKey(key);
    const params = new URLSearchParams(location.search);
    params.set("activeTab", key);
    navigate({ search: params.toString() }, { replace: true });
    // Reset filters appropriately when switching tabs
    if (key === "byDate") setText("");
  };

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider width={240} style={{ background: "#fff", borderRight: "1px solid #f0f0f0" }}>
        <div style={{ padding: 16 }}>
          <Typography.Title level={4} style={{ margin: 0 }}>OnlineDashboard</Typography.Title>
        </div>
        <Menu
          mode="inline"
          selectable
          selectedKeys={[activeKey]}
          onSelect={handleMenuSelect}
          items={[
            { key: "byDate", label: "By Date" },
            { key: "byServer", label: "By Server" },
            { key: "totalSales", label: "Total Sales" },
            { key: "salesByProduct", label: "Sales by Product" },
          ]}
          style={{ borderRight: 0 }}
        />
      </Sider>
      <Layout>
        <Header style={{ background: "#fff", padding: "16px 24px", borderBottom: "1px solid #f0f0f0" }}>
          <Typography.Title level={3} style={{ margin: 0 }}>
            {activeKey === "byDate" && "Orders by Date"}
            {activeKey === "byServer" && "Orders by Server"}
            {activeKey === "totalSales" && "Total Sales"}
            {activeKey === "salesByProduct" && "Sales by Product"}
          </Typography.Title>
        </Header>
        <Content style={{ margin: 0, padding: "24px 32px" }}>
          {/* Controls row */}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            {activeKey === "byServer" && <SearchServer onChange={onChange} />}
            {activeKey === "byDate" && (
              <SearchDate page={page} sendToParent={sendToParent} />
            )}
            {activeKey === "totalSales" && (
              <SearchDate showRange page={page} sendToParent={sendToParent} />
            )}
            {activeKey === "salesByProduct" && (
              <SalesByProductFilters onChange={setSalesFilters} />
            )}
            {/* Keep data loading for server tab even if date picker hidden */}
            {activeKey === "byServer" && (
              <div style={{ display: "none" }}>
                <SearchDate page={page} sendToParent={sendToParent} />
              </div>
            )}
          </div>

          {/* Total Sales KPI */}
          {activeKey === "totalSales" && (
            <div style={{ marginTop: 24 }}>
              {dateData?.range?.start && dateData?.range?.end ? (
                <Typography.Paragraph style={{ margin: "0 0 12px" }}>
                  Showing data from {new Date(dateData.range.start).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  {" "}to {new Date(dateData.range.end).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </Typography.Paragraph>
              ) : (dateData?.singleDate || dateData?.searchedDate) ? (
                <Typography.Paragraph style={{ margin: "0 0 12px" }}>
                  Showing data of {new Date(dateData.singleDate || dateData.searchedDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </Typography.Paragraph>
              ) : null}
              <Row gutter={16}>
                <Col span={8}>
                  <Card
                    style={{ backgroundColor: "#fafafa" }}
                    hoverable
                    title="Total Sale"
                    bordered
                  >
                    PKR {(dateData?.totalSaleRange?.totalPrice ?? dateData?.totalSale?.totalPrice) || 0}
                  </Card>
                </Col>
                <Col span={8}>
                  <Card
                    style={{ backgroundColor: "#fafafa" }}
                    hoverable
                    title="Total Customers"
                    bordered
                  >
                    {(
                      dateData?.totalCustomersRange?.totalCount ??
                      dateData?.data?.totalCount
                    ) || 0}
                  </Card>
                </Col>
                <Col span={8}>
                  <Card
                    style={{ backgroundColor: "#fafafa" }}
                    hoverable
                    title="Total Items sold"
                    bordered
                  >
                    {(
                      dateData?.totalItemsSoldRange?.totalCount ??
                      dateData?.totalItemsSold?.totalCount
                    ) || 0}
                  </Card>
                </Col>
              </Row>
              <div style={{ marginTop: 24 }}>
                <Typography.Title level={4} style={{ marginTop: 0 }}>Top Products</Typography.Title>
                <TopProductsTable date={dateData?.searchedDate} range={dateData?.range} />
              </div>
              <Row gutter={16} style={{ marginTop: 16 }}>
                <Col span={8}>
                  <Card
                    style={{ backgroundColor: "#fafafa" }}
                    hoverable
                    title="Most Selling Unit"
                    bordered
                  >
                    Name: {dateData?.mostSellingUnit?._id || "-"}
                    <br />
                    <span>Count: {dateData?.mostSellingUnit?.itemCount || 0}</span>
                  </Card>
                </Col>
              </Row>
            </div>
          )}

          {/* Orders table */}
          {(activeKey === "byDate" || activeKey === "byServer") && (
            <div style={{ marginTop: 24 }}>
              <OrdersTable dateData={dateData} text={text} />
            </div>
          )}

          {activeKey === "salesByProduct" && (
            <div style={{ marginTop: 24 }}>
              <SalesByProductTable filters={salesFilters} />
            </div>
          )}

          {/* Pagination */}
          {(activeKey === "byDate" || activeKey === "byServer") && (
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                justifyContent: "end",
                gap: 10,
                marginTop: 20,
              }}
            >
              <Button disabled={page === 1} type="primary" onClick={() => handlePage("prev")}>
                Prev
              </Button>
              <Button disabled={!dateData?.data?.order?.length} type="primary" onClick={() => handlePage("next")}>
                Next
              </Button>
            </div>
          )}
        </Content>
      </Layout>
    </Layout>
  );
};
export default OnlineDashboard;
