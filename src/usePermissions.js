// Cosa può fare chi è entrato (core/permissions.js), ovunque nell'area staff:
// const can = useCan(); can("tables.discount"). Lo dà StaffHome.jsx.
import { createContext, createElement, useCallback, useContext } from "react";
import { can } from "./core/permissions.js";

const Member = createContext(null);
export const PermissionsProvider = ({ member, children }) => createElement(Member.Provider, { value: member }, children);
export const useMember = () => useContext(Member);
export function useCan() {
  const member = useMember();
  return useCallback((key) => can(member, key), [member]);
}
