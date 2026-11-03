export const ROLES = [
  { value: "admin", label: "Administrator" },
  { value: "teacher", label: "Teacher" },
  { value: "parent", label: "Parent" },
  { value: "student", label: "Student" }
];

export function roleLabel(value) {
  return ROLES.find((role) => role.value === value)?.label ?? value;
}
