import type { BadgeColor } from '../components/ui';
import type { InvoiceStatus, OrderStatus, QuoteStatus } from './types';

export const QUOTE_STATUS: Record<QuoteStatus, { label: string; color: BadgeColor }> = {
  draft: { label: 'Nháp', color: 'gray' },
  sent: { label: 'Đã gửi khách', color: 'blue' },
  accepted: { label: 'Khách đồng ý', color: 'green' },
  rejected: { label: 'Từ chối', color: 'red' },
  converted: { label: 'Đã lên đơn', color: 'violet' },
};
export const ORDER_STATUS: Record<OrderStatus, { label: string; color: BadgeColor }> = {
  new: { label: 'Mới', color: 'gray' },
  confirmed: { label: 'Đã xác nhận', color: 'blue' },
  delivered: { label: 'Đã giao hàng', color: 'amber' },
  completed: { label: 'Hoàn thành', color: 'green' },
  cancelled: { label: 'Đã huỷ', color: 'red' },
};
export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; color: BadgeColor }> = {
  valid: { label: 'Hợp lệ', color: 'green' },
  adjusted: { label: 'Bị điều chỉnh', color: 'amber' },
  replaced: { label: 'Bị thay thế', color: 'gray' },
  cancelled: { label: 'Đã huỷ', color: 'red' },
};
