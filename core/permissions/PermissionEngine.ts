/**
 * Permission Engine for TDP ERP Core 2.0.
 *
 * Pure permission evaluation layer. Works exclusively on arrays of
 * permission strings. Knows nothing about users, roles, React, or
 * modules.
 */

export type Permission = string;

export type PermissionSet = Permission[];

/**
 * Returns true if the given permission is present in the set.
 */
export function can(permission: Permission, permissions: PermissionSet): boolean {
  return permissions.includes(permission);
}

/**
 * Returns true if at least one of the required permissions is present.
 */
export function canAny(permissions: PermissionSet, required: Permission[]): boolean {
  return required.some((p) => permissions.includes(p));
}

/**
 * Returns true if every required permission is present.
 */
export function canAll(permissions: PermissionSet, required: Permission[]): boolean {
  return required.every((p) => permissions.includes(p));
}
