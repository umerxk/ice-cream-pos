import { Button, Space } from "antd";
import Vtable from "../../Shared/Vtabel";

type ItemDetailsProps = {
  myOrder: any[];
  onIncrement: (label: string) => void;
  onDecrement: (label: string) => void;
};

export default function ItemDetails({ myOrder, onIncrement, onDecrement }: ItemDetailsProps) {
  const getOrderCols = () => {
    return {
      data: () => {
        const data: any = [];
        myOrder.forEach((row: any) => {
          data.push({
            key: row.label,
            items: row.label,
            quantity: row.count,
            price: row?.price * row?.count,
          });
        });
        return data;
      },
      cols: () => {
        return [
          {
            title: "Items",
            dataIndex: "items",
          },
          {
            title: "Quantity",
            dataIndex: "quantity",
          },
          {
            title: "Price",
            dataIndex: "price",
          },
          {
            title: "Actions",
            key: "actions",
            width: 140,
            render: (_: any, row: any) => (
              <Space size="small">
                <Button
                  size="small"
                  onClick={() => onDecrement(row.items)}
                >
                  -
                </Button>
                <Button
                  size="small"
                  type="primary"
                  onClick={() => onIncrement(row.items)}
                >
                  +
                </Button>
              </Space>
            ),
          },
        ];
      },
    };
  };

  return (
    <>
      <Vtable getCols={getOrderCols()} />
      <br />
      <br />
    </>
  );
}
