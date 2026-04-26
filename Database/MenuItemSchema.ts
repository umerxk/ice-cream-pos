const mongoose = require("mongoose");

const MenuItemSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    value: { type: String, required: true },
    price: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      // Can be number or { small: Number, large: Number }
    },
    category: { type: String, required: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("MenuItem", MenuItemSchema);
