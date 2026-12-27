# Zero-Cost `DEV_SANDBOX` Guide & Draft Legal Templates

All 4 backends now return `devOtp` in `/otp/request` responses **only when `NODE_ENV !== "production"`** so you can test every login, signup, bank update, and transfer flow locally for **₹0**.

> **Security:** Never run with `NODE_ENV=development` on a public server. In production (`NODE_ENV=production`), `devOtp` is automatically omitted.

---

## Draft Privacy Policy *(review with counsel before launch)*
- **Data collected:** Name, phone, email, delivery address, order history, and masked bank references (last 4 digits only).
- **Payments:** Raw card numbers, CVVs, and card photos are never stored.
- **Account deletion:** Users may request account deletion from their profile screen (root Master Admin authority is protected by database rule).

## Draft Terms of Service *(review with counsel before launch)*
- **Orders:** One merchant per order. Non-COD orders may be cancelled within **2 minutes (`120s`)** of placement before packing.
- **Delivery:** Prepaid orders require the customer's **6-digit Delivery OTP** on handoff.
- **Merchant / Driver access:** Accounts remain `PENDING` until approved by **Samanvaya — Master Admin**.

## Draft GST Invoice Breakdown Formula
- `taxable_value = round(subtotal / (1 + gst_rate))` (e.g., `5%` or `18%` per HSN category)
- `cgst = gst_amount / 2`, `sgst = gst_amount / 2` (intra-state)
- `grand_total = subtotal + delivery_fee - loyalty_discount`
