import { brand } from "@/lib/brand"
import { CustomerDetailContent } from "./customer-detail-content"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: `Müşteri Detayı | ${brand.name}`,
  description: "Müşteri hesap detayları ve veresiye geçmişi",
}

export default function CustomerDetailPage() {
  return <CustomerDetailContent />
}
