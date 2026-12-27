import Constants, { AppOwnership, ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import type { RazorpayOrder, RazorpayPaymentResult } from './api';

type CheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description: string;
  prefill: RazorpayOrder['prefill'];
  theme: { color: string };
  handler: (result: Partial<RazorpayPaymentResult>) => void;
  modal: { ondismiss: () => void };
};

type CheckoutFailure = { error?: { description?: string } };
type CheckoutInstance = {
  open: () => void;
  on: (event: 'payment.failed', handler: (failure: CheckoutFailure) => void) => void;
};
type CheckoutConstructor = new (options: CheckoutOptions) => CheckoutInstance;

const requirePaymentResult = (
  result: Partial<RazorpayPaymentResult>,
): RazorpayPaymentResult => {
  if (
    typeof result.razorpay_order_id !== 'string' ||
    typeof result.razorpay_payment_id !== 'string' ||
    typeof result.razorpay_signature !== 'string'
  )
    throw new Error('Razorpay did not return the payment verification details.');
  return {
    razorpay_order_id: result.razorpay_order_id,
    razorpay_payment_id: result.razorpay_payment_id,
    razorpay_signature: result.razorpay_signature,
  };
};

declare global {
  interface Window {
    Razorpay?: CheckoutConstructor;
  }
}

let checkoutScript: Promise<void> | null = null;

const loadCheckoutScript = () => {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutScript) {
    checkoutScript = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => {
        if (window.Razorpay) resolve();
        else reject(new Error('Razorpay Checkout did not initialize.'));
      };
      script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'));
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      checkoutScript = null;
      throw error;
    });
  }
  return checkoutScript;
};

const checkoutOptions = (order: RazorpayOrder) => ({
  key: order.keyId,
  amount: order.amount,
  currency: order.currency,
  order_id: order.orderId,
  name: order.name,
  description: order.description,
  prefill: order.prefill,
  theme: { color: '#155C46' },
});

export const openRazorpayCheckout = async (
  order: RazorpayOrder,
): Promise<RazorpayPaymentResult> => {
  if (Platform.OS === 'web') {
    await loadCheckoutScript();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (action: () => void) => {
        if (settled) return;
        settled = true;
        action();
      };
      const checkout = new window.Razorpay!({
        ...checkoutOptions(order),
        handler: (result) =>
          finish(() => {
            try {
              resolve(requirePaymentResult(result));
            } catch (error) {
              reject(error);
            }
          }),
        modal: {
          ondismiss: () =>
            finish(() => reject(new Error('Razorpay Checkout was closed.'))),
        },
      });
      checkout.on('payment.failed', (failure) =>
        finish(() =>
          reject(new Error(failure.error?.description || 'Razorpay payment failed.')),
        ),
      );
      checkout.open();
    });
  }

  if (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient &&
    Constants.appOwnership === AppOwnership.Expo
  )
    throw new Error(
      "Razorpay's mobile checkout is unavailable in Expo Go. Test on web with `npm run web`, or use a native development build.",
    );

  try {
    const { default: RazorpayCheckout } = await import('react-native-razorpay');
    const result = await RazorpayCheckout.open(checkoutOptions(order));
    return requirePaymentResult(result);
  } catch (error) {
    const description =
      typeof error === 'object' &&
      error !== null &&
      'description' in error &&
      typeof error.description === 'string'
        ? error.description
        : error instanceof Error
          ? error.message
          : 'Razorpay checkout could not be opened.';
    throw new Error(description);
  }
};
