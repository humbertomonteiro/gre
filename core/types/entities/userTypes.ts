export interface UserProps {
  id: string;
  name: string;
  email: string;
  updatedAt?: Date;
  createdAt?: Date;
}

export type UpdateUserProps = Partial<
  Omit<UserProps, "id" | "createdAt" | "updatedAt">
>;
