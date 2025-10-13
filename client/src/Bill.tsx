import BillDetails from "./BillDetails";

const Bill = ({dailyOrderNumber, grandTotal, getPrice, userData, orderNumber, myOrder }: any) => {
  return (
      <BillDetails
        orderNumber={orderNumber}
        server={userData?.serverName}
        tableNo={userData?.tableNo}
        getPrice={getPrice}
        grandTotal={grandTotal}
        myOrder={myOrder}
        dailyOrderNumber={dailyOrderNumber}
      />
  );
};

export default Bill;
