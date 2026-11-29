// Payment provider contract — provider-agnostic. Real providers (WiPay, FAC/
// PowerTranz, local acquirer gateway) must use hosted fields/checkout so card
// data never touches Tropos (PCI DSS SAQ-A scope), and signed webhooks.
export interface PaymentResult { status: 'authorised' | 'captured' | 'declined' | 'failed'; providerRef: string; detail: string }
export interface PaymentProvider {
  key: string;
  simulated: boolean;
  capture(input: { amountMinor: number; currency: string; reference: string; method: string }): Promise<PaymentResult>;
  refund(input: { providerRef: string; amountMinor: number; currency: string; reference: string }): Promise<{ status: 'processed' | 'failed'; providerRef: string }>;
}
