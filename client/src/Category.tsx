import { Card } from "antd";
import { useState } from "react";
import { getCategoryIcon, getCategoryDisplayName } from "./adminMenuIcons";
import { AppstoreOutlined, CarOutlined } from "@ant-design/icons";

const { Meta } = Card;

export default function Category({ cat, onClick }: any) {
  const [imgError, setImgError] = useState(false);
  const catLabel = (cat?.label || "").toLowerCase();
  const isDeliver = catLabel === "deliver";
  const isFries = catLabel === "fries";
  const iconSrc = getCategoryIcon(cat?.label);
  const displayName = getCategoryDisplayName(cat?.label);

  return (
    <Card
      onClick={onClick}
      hoverable
      style={{
        width: 220,
        borderRadius: 16,
        overflow: "hidden",
        border: "none",
        boxShadow: "0 4px 14px rgba(0,0,0,0.08)",
        transition: "transform 0.2s ease, box-shadow 0.2s ease",
      }}
      bodyStyle={{ padding: "20px 16px", textAlign: "center" }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(-4px)";
        e.currentTarget.style.boxShadow = "0 12px 24px rgba(0,0,0,0.12)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.boxShadow = "0 4px 14px rgba(0,0,0,0.08)";
      }}
    >
      <div
        style={{
          width: 80,
          height: 80,
          margin: "0 auto 12px",
          borderRadius: 14,
          background: "linear-gradient(145deg, #f8f9fa 0%, #e9ecef 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {isDeliver ? (
          <CarOutlined style={{ fontSize: 40, color: "#1890ff" }} />
        ) : isFries ? (
          <span style={{ fontSize: 44 }} role="img" aria-label="fries">🍟</span>
        ) : !imgError && iconSrc ? (
          <img
            src={iconSrc}
            alt=""
            style={{ width: 48, height: 48, objectFit: "contain" }}
            onError={() => setImgError(true)}
          />
        ) : (
          <AppstoreOutlined style={{ fontSize: 36, color: "#adb5bd" }} />
        )}
      </div>
      <Meta
        title={<span style={{ fontWeight: 600, fontSize: 15 }}>{displayName}</span>}
        style={{ marginBottom: 0 }}
      />
    </Card>
  );
}
