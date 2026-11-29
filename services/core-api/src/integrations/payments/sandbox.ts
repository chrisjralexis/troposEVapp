import type { PaymentProvider } from './types';
/** Sandbox: amounts ending in 13 cents decline (test hook); everything else succeeds. SIMULATION ONLY. */
export function createPaymentSandbox(): PaymentProvider {
  let n = 0;
  return {
    key: 'pay.sandbox',
    simulated: true,
    async capture({ amountMinor, method }) {
      n++;
      if (method === 'card_sandbox' && amountMinor % 100 === 13) return { status: 'declined', providerRef: `SBX-D${n}`, detail: 'Card declined (sandbox test amount)' };
      return { status: 'captured', providerRef: `SBX-${Date.now()}-${n}`, detail: 'Captured (sandbox)' };
    },
    async refund({ providerRef }) { return { status: 'processed', providerRef: `${providerRef}-R${++n}` }; },
  };
}
