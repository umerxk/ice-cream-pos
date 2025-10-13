const mongoose = require("mongoose");

const DailyCounterSchema = new mongoose.Schema(
  {
    date: { type: String, unique: true }, // YYYY-MM-DD
    seq: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("DailyCounter", DailyCounterSchema);


