"use client";

import { useActionState } from "react";
import { Lock } from "lucide-react";
import { checkout, type CheckoutState } from "@/app/actions/shop";
import { SubmitButton } from "@/components/submit-button";

const STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta",
  "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi",
  "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
];

export function CheckoutForm({ defaultName }: { defaultName: string }) {
  const [state, action] = useActionState<CheckoutState, FormData>(checkout, {});
  return (
    <form key={state.attempt ?? 0} action={action} className="space-y-3" aria-describedby="checkout-note">
      <h3 className="font-medium">Deliver to</h3>
      <div>
        <label htmlFor="fullName" className="label">Full name</label>
        <input id="fullName" name="fullName" defaultValue={state.values?.fullName ?? defaultName} required maxLength={80} autoComplete="name" className="field" />
      </div>
      <div>
        <label htmlFor="phone" className="label">Phone number</label>
        <input id="phone" name="phone" defaultValue={state.values?.phone} required inputMode="tel" placeholder="08012345678" autoComplete="tel" className="field" />
      </div>
      <div>
        <label htmlFor="address" className="label">Address</label>
        <input id="address" name="address" defaultValue={state.values?.address} required maxLength={200} autoComplete="street-address" className="field" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="city" className="label">City</label>
          <input id="city" name="city" defaultValue={state.values?.city} required maxLength={60} autoComplete="address-level2" className="field" />
        </div>
        <div>
          <label htmlFor="state" className="label">State</label>
          <select id="state" name="state" required defaultValue={state.values?.state ?? ""} className="field">
            <option value="" disabled>Choose</option>
            {STATES.map((name) => (
              <option key={name} value={name}>{name === "FCT" ? "FCT (Abuja)" : name}</option>
            ))}
          </select>
        </div>
      </div>
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <SubmitButton className="btn w-full" pendingText="Opening Paystack…">
        <Lock size={16} aria-hidden /> Pay with Paystack
      </SubmitButton>
      <p id="checkout-note" className="text-xs text-slate-500">
        Your items are held for 30 minutes while you pay. The order is confirmed once Paystack confirms the payment.
      </p>
    </form>
  );
}
