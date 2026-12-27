declare module 'react-native-razorpay' {
  type RazorpayOptions = {
    key: string;
    amount: number | string;
    currency?: string;
    order_id?: string;
    name?: string;
    description?: string;
    prefill?: {
      name?: string;
      email?: string;
      contact?: string;
    };
    theme?: { color?: string };
  };

  type RazorpayPaymentResult = {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  };

  const RazorpayCheckout: {
    open(options: RazorpayOptions): Promise<RazorpayPaymentResult>;
  };

  export default RazorpayCheckout;
}
