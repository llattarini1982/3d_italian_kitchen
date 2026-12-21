import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import Purchases, {
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesError,
  type PurchasesPackage,
} from 'react-native-purchases';

/** RevenueCat entitlement identifier that unlocks Italian Kitchen Pro. */
export const PRO_ENTITLEMENT = 'italian_kitchen_pro';

/**
 * Public RevenueCat iOS SDK key (safe to ship inside the app; it is not a secret).
 * EXPO_PUBLIC_REVENUECAT_IOS_KEY overrides it when set.
 */
const FALLBACK_IOS_KEY = 'appl_QuQhxvbzqIZdCnfkFmMLxrJaYwC';
const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim() || FALLBACK_IOS_KEY;

export type PurchaseOutcome = 'purchased' | 'cancelled' | 'failed' | 'unavailable';
export type RestoreOutcome = 'restored' | 'none' | 'failed' | 'unavailable';

type ProContextValue = {
  /** True when the Italian Kitchen Pro entitlement is active. */
  isPro: boolean;
  /** True while the first customer info / offerings load is still running. */
  isLoading: boolean;
  /** True when the RevenueCat SDK was configured and can sell / restore. */
  isStoreAvailable: boolean;
  monthlyPackage: PurchasesPackage | null;
  annualPackage: PurchasesPackage | null;
  purchasePackage: (pkg: PurchasesPackage) => Promise<PurchaseOutcome>;
  restorePurchases: () => Promise<RestoreOutcome>;
  refreshCustomerInfo: () => Promise<void>;
};

const ProContext = createContext<ProContextValue | null>(null);

let configured = false;

/**
 * Configures RevenueCat once. Returns false (instead of throwing) when the SDK
 * can't run here, e.g. Android without a Google key, so the app keeps working.
 */
function configurePurchases(): boolean {
  if (configured) return true;
  try {
    // Only an App Store key exists for now; configuring another store with it would fail.
    if (Platform.OS !== 'ios' && Platform.OS !== 'web') return false;
    if (!IOS_KEY.startsWith('appl_')) return false;
    // Expo Go has no App Store: RevenueCat rejects appl_ keys there and logs a red error. Run as free.
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return false;
    Purchases.configure({ apiKey: IOS_KEY });
    configured = true;
    return true;
  } catch (error) {
    console.warn('[Pro] RevenueCat could not be configured', error);
    return false;
  }
}

function hasPro(info: CustomerInfo | null): boolean {
  return !!info?.entitlements.active[PRO_ENTITLEMENT];
}

function isCancelled(error: unknown): boolean {
  const e = error as Partial<PurchasesError> | undefined;
  return !!e && (e.userCancelled === true || e.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR);
}

export function ProProvider({ children }: { children: ReactNode }) {
  const [available] = useState(configurePurchases);
  const [isPro, setIsPro] = useState(false);
  const [isLoading, setIsLoading] = useState(available);
  const [monthlyPackage, setMonthlyPackage] = useState<PurchasesPackage | null>(null);
  const [annualPackage, setAnnualPackage] = useState<PurchasesPackage | null>(null);

  const applyInfo = useCallback((info: CustomerInfo) => {
    setIsPro(hasPro(info));
  }, []);

  const loadOfferings = useCallback(async () => {
    try {
      const offerings = await Purchases.getOfferings();
      const offering = offerings.all.default ?? offerings.current;
      if (!offering) return;
      const monthly =
        offering.monthly ?? offering.availablePackages.find((p) => p.identifier === '$rc_monthly') ?? null;
      const annual =
        offering.annual ?? offering.availablePackages.find((p) => p.identifier === '$rc_annual') ?? null;
      setMonthlyPackage(monthly);
      setAnnualPackage(annual);
    } catch (error) {
      // Products not set up in App Store Connect yet, or offline: the paywall shows fallback prices.
      console.warn('[Pro] Could not load offerings', error);
    }
  }, []);

  const refreshCustomerInfo = useCallback(async () => {
    if (!available) return;
    try {
      applyInfo(await Purchases.getCustomerInfo());
    } catch (error) {
      console.warn('[Pro] Could not refresh customer info', error);
    }
  }, [available, applyInfo]);

  useEffect(() => {
    if (!available) return;
    let active = true;
    const listener = (info: CustomerInfo) => {
      if (active) applyInfo(info);
    };
    try {
      Purchases.addCustomerInfoUpdateListener(listener);
    } catch {
      // Listener not supported in this runtime.
    }
    (async () => {
      await Promise.all([refreshCustomerInfo(), loadOfferings()]);
      if (active) setIsLoading(false);
    })();
    return () => {
      active = false;
      try {
        Purchases.removeCustomerInfoUpdateListener(listener);
      } catch {
        // Ignore.
      }
    };
  }, [available, applyInfo, refreshCustomerInfo, loadOfferings]);

  const purchasePackage = useCallback(
    async (pkg: PurchasesPackage): Promise<PurchaseOutcome> => {
      if (!available) return 'unavailable';
      try {
        const { customerInfo } = await Purchases.purchasePackage(pkg);
        applyInfo(customerInfo);
        return hasPro(customerInfo) ? 'purchased' : 'failed';
      } catch (error) {
        if (isCancelled(error)) return 'cancelled';
        console.warn('[Pro] Purchase failed', error);
        return 'failed';
      }
    },
    [available, applyInfo],
  );

  const restorePurchases = useCallback(async (): Promise<RestoreOutcome> => {
    if (!available) return 'unavailable';
    try {
      const info = await Purchases.restorePurchases();
      applyInfo(info);
      return hasPro(info) ? 'restored' : 'none';
    } catch (error) {
      console.warn('[Pro] Restore failed', error);
      return 'failed';
    }
  }, [available, applyInfo]);

  const value = useMemo<ProContextValue>(
    () => ({
      isPro,
      isLoading,
      isStoreAvailable: available,
      monthlyPackage,
      annualPackage,
      purchasePackage,
      restorePurchases,
      refreshCustomerInfo,
    }),
    [isPro, isLoading, available, monthlyPackage, annualPackage, purchasePackage, restorePurchases, refreshCustomerInfo],
  );

  return <ProContext.Provider value={value}>{children}</ProContext.Provider>;
}

export function usePro() {
  const context = useContext(ProContext);
  if (!context) {
    throw new Error('usePro must be used inside ProProvider');
  }
  return context;
}
