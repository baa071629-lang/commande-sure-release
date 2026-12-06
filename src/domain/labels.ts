import type { ConfirmationStatus, DeliveryStatus, PaymentStatus, ReturnRecovery } from './types'

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  new: 'Nouvelle',
  awaiting_confirmation: 'En attente de confirmation',
  confirmed: 'Confirmée',
  preparing: 'En préparation',
  shipped: 'Expédiée',
  in_transit: 'En cours de livraison',
  delivered: 'Livrée',
  refused: 'Refusée',
  returned: 'Retournée',
  cancelled: 'Annulée',
}

export const DELIVERY_STATUS_TONE: Record<DeliveryStatus, 'slate' | 'blue' | 'amber' | 'green' | 'red' | 'purple'> = {
  new: 'slate',
  awaiting_confirmation: 'amber',
  confirmed: 'blue',
  preparing: 'blue',
  shipped: 'purple',
  in_transit: 'purple',
  delivered: 'green',
  refused: 'red',
  returned: 'red',
  cancelled: 'slate',
}

export const CONFIRMATION_STATUS_LABELS: Record<ConfirmationStatus, string> = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  declined: 'Refusée',
}

export const CONFIRMATION_STATUS_TONE: Record<ConfirmationStatus, 'slate' | 'green' | 'red'> = {
  pending: 'slate',
  confirmed: 'green',
  declined: 'red',
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Non payée',
  partial: 'Partiellement payée',
  paid: 'Payée',
}

export const PAYMENT_STATUS_TONE: Record<PaymentStatus, 'red' | 'amber' | 'green'> = {
  unpaid: 'red',
  partial: 'amber',
  paid: 'green',
}

export const RETURN_RECOVERY_LABELS: Record<Exclude<ReturnRecovery, null>, string> = {
  resellable: 'Récupéré, revendable',
  damaged: 'Récupéré, endommagé',
  lost: 'Perdu',
  not_returned: 'Non récupéré',
}

export const ORDER_SOURCE_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
}

export function orderSourceLabel(source: string): string {
  return ORDER_SOURCE_LABELS[source] ?? source
}
