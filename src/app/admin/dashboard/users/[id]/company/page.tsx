import { redirect } from "next/navigation";

/** Los datos y contactos del proveedor ahora se editan en su página de Editar. */
export default async function CarrierCompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin/dashboard/users/${id}/edit`);
}
