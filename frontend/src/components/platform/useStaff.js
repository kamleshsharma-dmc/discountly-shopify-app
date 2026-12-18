import { useEffect, useState } from "react";
import { platformApi } from "../../services/platformApi";

// Current staff member + role (owner/admin/manager/viewer) — ek baar load, sab screens share karti hain
let cached = null;
let pending = null;

export function useStaff() {
  const [staff, setStaff] = useState(cached);
  useEffect(() => {
    if (cached) return;
    pending = pending || platformApi.me().then((d) => { cached = d.staff; return cached; }).catch(() => null).finally(() => { pending = null; });
    pending.then((s) => s && setStaff(s));
  }, []);
  return staff;
}

export function clearStaffCache() {
  cached = null;
}
