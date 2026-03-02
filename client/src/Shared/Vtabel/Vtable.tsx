import { Table } from "antd";

const Vtable = ({ getCols, isPagination }: any) => {
  return (
    <Table
      style={{ fontSize: 14 }}
      columns={getCols.cols()}
      dataSource={getCols.data()}
      scroll={{ y: 240 }}
      pagination={!isPagination ? false : { position: ["bottomRight"] }}
      size="middle"
      locale={{ emptyText: "No items yet — pick from the menu" }}
    />
  );
};
export default Vtable;
