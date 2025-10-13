import { useEffect, useMemo, useState } from "react";
import { Table } from "antd";
import axios from "axios";

export default function TopProductsTable({ date, range, category }: any) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        if (range?.start && range?.end) {
          const { data } = await axios.get("https://ice-cream-pos.onrender.com/atlas/sales-by-product-range", {
            params: { start: range.start, end: range.end, category },
          });
          setRows(data || []);
          return;
        }
        if (date) {
          const { data } = await axios.get("https://ice-cream-pos.onrender.com/atlas/sales-by-product", {
            params: { date, category },
          });
          setRows(data || []);
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [date, range?.start, range?.end, category]);

  const columns = useMemo(
    () => [
      { title: "Name", dataIndex: "_id", key: "name" },
      { title: "Category", dataIndex: "category", key: "category" },
      { title: "Total Units Sold", dataIndex: "totalQuantity", key: "qty", sorter: (a: any, b: any) => (a.totalQuantity || 0) - (b.totalQuantity || 0) },
      { title: "Revenue", dataIndex: "totalSales", key: "sales", sorter: (a: any, b: any) => (a.totalSales || 0) - (b.totalSales || 0), render: (v: number) => "PKR " + (Number(v) || 0).toLocaleString("en-IN") },
    ],
    []
  );

  return (
    <Table
      rowKey={(r) => `${r._id}-${r.category}`}
      loading={loading}
      dataSource={rows}
      columns={columns}
      pagination={{ pageSize: 10 }}
    />
  );
}


