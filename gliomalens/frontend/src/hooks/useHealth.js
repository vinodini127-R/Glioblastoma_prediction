import { useEffect, useState } from "react";
import { Api } from "@/lib/api";

let cache = null;
export function useHealth() {
  const [health, setHealth] = useState(cache);
  const [error, setError] = useState(null);
  useEffect(() => {
    let alive = true;
    Api.health()
      .then((h) => { cache = h; alive && setHealth(h); })
      .catch(() => alive && setError("offline"));
    return () => { alive = false; };
  }, []);
  return { health, offline: !!error, loading: !health && !error };
}
