export type Employee = {
  id: number;
  employeeNo: string;
  fullName: string;
  position: string | null;
  email: string | null;
  contactNo: string | null;
  departmentId: number;
  departmentName: string;
  divisionId: number | null;
  divisionName: string | null;
  isActive: boolean;
  userId: number | null;
  username: string | null;
};
