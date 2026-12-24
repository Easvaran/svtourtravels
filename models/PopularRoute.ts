import { Schema, model, models } from "mongoose";

const PopularRouteSchema = new Schema(
  {
    from: { type: String, required: true, trim: true, maxlength: 100 },
    to: { type: String, required: true, trim: true, maxlength: 100 },
    routeKey: { type: String, required: true, unique: true, select: false },
    status: { type: String, enum: ["active", "inactive", "deleted"], default: "active" },
    sortOrder: { type: Number, min: 0, max: 9999, default: 0 },
  },
  { timestamps: true }
);

PopularRouteSchema.index({ status: 1, sortOrder: 1 });

const PopularRoute = models.PopularRoute || model("PopularRoute", PopularRouteSchema);

export default PopularRoute;