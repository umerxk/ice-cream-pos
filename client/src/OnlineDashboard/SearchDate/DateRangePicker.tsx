import { DatePicker } from "antd";
import axios from "axios";
const { RangePicker } = DatePicker;

const url = "http://localhost:5001/atlas";

export default function DateRangePicker({ sendToParent }: any) {
  const onRangeChange = async (dates: any, dateStrings: [string, string]) => {
    const [start, end] = dateStrings;
    if (start && end) {
      const [saleRes, custRes, itemsRes] = await Promise.all([
        axios.get(`${url}/total-sale-range`, { params: { start, end } }),
        axios.get(`${url}/total-customers-range`, { params: { start, end } }),
        axios.get(`${url}/total-items-sold-range`, { params: { start, end } }),
      ]);
      sendToParent((prev: any) => ({
        ...prev,
        range: { start, end },
        totalSaleRange: saleRes.data,
        totalCustomersRange: custRes.data,
        totalItemsSoldRange: itemsRes.data,
      }));
    }
  };

  return <RangePicker onChange={onRangeChange} />;
}


