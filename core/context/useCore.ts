import { useContext } from "react";
import { CoreContext, CoreContextValue } from "./CoreContext";

export function useCore(): CoreContextValue {
  const context = useContext(CoreContext);
  if (!context) {
    throw new Error("useCore must be used within a CoreProvider");
  }
  return context;
}
