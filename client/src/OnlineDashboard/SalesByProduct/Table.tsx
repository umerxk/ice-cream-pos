import { useEffect, useMemo, useState } from "react";
import { Table } from "antd";
import axios from "axios";

const API_URL = "https://ice-cream-pos.onrender.com";

export default function SalesByProductTable({ filters }: any) {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<any[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const params: any = {};
        if (filters?.date) params.date = filters.date;
        if (filters?.category) params.category = filters.category;
        const { data } = await axios.get(`${API_URL}/atlas/sales-by-product`, { params });
        setRows(data || []);
      } catch (e) {
        setRows([]);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [filters?.date, filters?.category]);


  const columns = useMemo(
    () => [
      {
        title: "Product",
        dataIndex: "_id",
        key: "name",
        sorter: (a: any, b: any) => (a._id || "").localeCompare(b._id || ""),
      },
      {
        title: "Category",
        dataIndex: "category",
        key: "category",
        sorter: (a: any, b: any) => (a.category || "").localeCompare(b.category || ""),
      },
      {
        title: "Total Quantity",
        dataIndex: "totalQuantity",
        key: "qty",
        sorter: (a: any, b: any) => (a.totalQuantity || 0) - (b.totalQuantity || 0),
      },
      {
        title: "Total Sales",
        dataIndex: "totalSales",
        key: "sales",
        sorter: (a: any, b: any) => (a.totalSales || 0) - (b.totalSales || 0),
        render: (v: number) => {
          const amount = Number(v) || 0;
          return "PKR " + amount.toLocaleString("en-IN");
        },
      },
      {
        title: "Last Sold",
        dataIndex: "lastSoldAt",
        key: "date",
        sorter: (a: any, b: any) =>
          new Date(a.lastSoldAt || 0).getTime() - new Date(b.lastSoldAt || 0).getTime(),
        render: (v: string) => new Date(v).toLocaleString(),
      },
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


