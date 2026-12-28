export type Customer = {
  id: string;
  fullName: string;
  identification: string;
  address: string;
  phone: string | null;
  email: string | null;
};

/** Enough to tell customers apart when picking one. */
export type CustomerSummary = Pick<Customer, "id" | "fullName" | "identification">;

export type CustomerPage = {
  customers: Customer[];
  total: number;
  /** The page actually shown, which is 1 when the requested one does not exist. */
  page: number;
};
