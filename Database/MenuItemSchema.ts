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
  },
  { timestamps: true }
);

module.exports = mongoose.model("MenuItem", MenuItemSchema);
