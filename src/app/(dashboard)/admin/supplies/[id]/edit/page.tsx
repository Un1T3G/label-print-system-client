import { SupplyEditorPage } from '@/features/supplies';

export default async function EditSupplyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supplyId = Number(id);
  return <SupplyEditorPage supplyId={Number.isFinite(supplyId) ? supplyId : undefined} />;
}
