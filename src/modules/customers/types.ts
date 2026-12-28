export type Customer = {
  id: string;
  fullName: string;
  identification: string;
  address: string;
  phone: string | null;
  email: string | null;
  createdAt: string;
};

/** Enough to tell customers apart when picking one. */
export type CustomerSummary = Pick<Customer, "id" | "fullName" | "identification">;

export type CustomerSort = "name" | "created";
export type SortDirection = "asc" | "desc";

export type CustomerPage = {
  customers: Customer[];
  total: number;
  /** The page actually shown, which is 1 when the requested one does not exist. */
  page: number;
};
