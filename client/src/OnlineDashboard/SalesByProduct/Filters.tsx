import { DatePicker, Select, Space } from "antd";
import dayjs from "dayjs";
import { useMenu } from "../../MenuContext";

export default function SalesByProductFilters({ onChange }: any) {
  const { wholeMenu } = useMenu();
  const categories = Array.from(
    new Set(wholeMenu.map((i: any) => i.category))
  ).map((c) => ({ label: c, value: c }));

  const handleDate = (_date: any, dateString: string) => {
    onChange((prev: any) => ({ ...prev, date: dateString || "all" }));
  };

  const handleCategory = (value: string | undefined) => {
    onChange((prev: any) => ({ ...prev, category: value || undefined }));
  };

  return (
    <Space direction="horizontal" wrap>
      <DatePicker
        size="large"
        allowClear
        onChange={handleDate}
        placeholder="Select date (optional)"
        disabledDate={(d) => d && d > dayjs()}
      />
      <Select
        allowClear
        size="large"
        style={{ minWidth: 240 }}
        placeholder="Select category (optional)"
        options={categories}
        onChange={handleCategory}
      />
    </Space>
  );
}


