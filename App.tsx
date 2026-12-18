import React, {
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from "react";
import * as SecureStore from "expo-secure-store";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import {
  api,
  ApiEnquiry,
  ApiListing,
  AppUser,
  setToken,
  SubscriptionPlan,
  SubscriptionStatus,
} from "./src/api";

type Kind = "Rent" | "Sale";
type Tab = "Explore" | "Saved" | "Inbox" | "Profile";
type Listing = ApiListing;
type ListingDraft = {
  title: string;
  city: string;
  locality: string;
  price: string;
  propertyType: string;
  description: string;
  areaSqft: string;
  areaType: string;
  plotAreaSqft: string;
  bedrooms: string;
  bathrooms: string;
  balconies: string;
  floorNumber: string;
  totalFloors: string;
  propertyAge: string;
  ownershipType: string;
  facing: string;
  overlooking: string;
  flooring: string;
  furnishing: string;
  parkingSpaces: string;
  securityDeposit: string;
  maintenance: string;
  availableFrom: string;
  leaseMonths: string;
  tenantPreference: string;
  amenities: string[];
};
const createListingDraft = (city = "Bengaluru"): ListingDraft => ({
  title: "",
  city,
  locality: "",
  price: "",
  propertyType: "Apartment",
  description: "",
  areaSqft: "1000",
  areaType: "Built-up",
  plotAreaSqft: "",
  bedrooms: "2",
  bathrooms: "1",
  balconies: "0",
  floorNumber: "",
  totalFloors: "",
  propertyAge: "",
  ownershipType: "",
  facing: "",
  overlooking: "",
  flooring: "",
  furnishing: "",
  parkingSpaces: "0",
  securityDeposit: "",
  maintenance: "",
  availableFrom: "",
  leaseMonths: "",
  tenantPreference: "",
  amenities: [],
});
const AMENITY_OPTIONS = [
  "Lift",
  "Power backup",
  "Security",
  "Gym",
  "Swimming pool",
  "Garden",
  "Children's play area",
  "Clubhouse",
  "Water supply",
  "Pet friendly",
  "Wi-Fi",
  "Air conditioning",
];
const MAX_LISTING_IMAGES = 10;
const MAX_LISTING_VIDEOS = 3;
const MAX_VIDEO_DURATION_MS = 60 * 1000;
const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024;
const optionalNumber = (value: string) =>
  value.trim() ? Number(value) : undefined;
const C = {
  ink: "#202B28",
  muted: "#7B8580",
  green: "#284F42",
  mint: "#E7EFE8",
  paper: "#F7F7F3",
  line: "#E7E8E1",
  coral: "#D8795E",
  white: "#FFFFFF",
};
type IconName = ComponentProps<typeof Ionicons>["name"];

function ListingVideo({
  uri,
  style,
}: {
  uri: string;
  style: StyleProp<ViewStyle>;
}) {
  const player = useVideoPlayer(uri);
  return (
    <VideoView
      player={player}
      style={style}
      contentFit="cover"
      nativeControls
    />
  );
}

function DetailMetric({
  icon,
  value,
  label,
}: {
  icon: IconName;
  value: string;
  label: string;
}) {
  return (
    <View style={s.detailMetricCard}>
      <View style={s.detailMetricIcon}>
        <Ionicons name={icon} size={19} color={C.green} />
      </View>
      <Text style={s.detailMetricValue}>{value}</Text>
      <Text style={s.detailMetricLabel}>{label}</Text>
    </View>
  );
}

function DetailFact({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string;
}) {
  return (
    <View style={s.detailFactCard}>
      <Ionicons name={icon} size={18} color={C.green} />
      <View style={s.detailFactCopy}>
        <Text style={s.detailFactLabel}>{label}</Text>
        <Text style={s.detailFactValue}>{value}</Text>
      </View>
    </View>
  );
}

function amenityIcon(name: string): IconName {
  const amenity = name.toLowerCase();
  if (amenity.includes("lift")) return "arrow-up-outline";
  if (amenity.includes("power")) return "flash-outline";
  if (amenity.includes("security")) return "shield-checkmark-outline";
  if (amenity.includes("gym")) return "fitness-outline";
  if (amenity.includes("pool") || amenity.includes("water"))
    return "water-outline";
  if (amenity.includes("garden")) return "leaf-outline";
  if (amenity.includes("children")) return "happy-outline";
  if (amenity.includes("pet")) return "paw-outline";
  if (amenity.includes("wi-fi")) return "wifi-outline";
  if (amenity.includes("air conditioning")) return "snow-outline";
  return "home-outline";
}

export default function App() {
  const [kind, setKind] = useState<Kind>("Rent");
  const [tab, setTab] = useState<Tab>("Explore");
  const [saved, setSaved] = useState<string[]>([]);
  const [homes, setHomes] = useState<Listing[]>([]);
  const [myListings, setMyListings] = useState<Listing[]>([]);
  const [enquiries, setEnquiries] = useState<ApiEnquiry[]>([]);
  const [user, setUser] = useState<AppUser | null>(null);
  const [subscriptionInfo, setSubscriptionInfo] =
    useState<SubscriptionStatus | null>(null);
  const [query, setQuery] = useState("Bengaluru");
  const [selected, setSelected] = useState<Listing | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authStep, setAuthStep] = useState<
    "phone" | "code" | "signup" | "email"
  >("phone");
  const [phone, setPhone] = useState("+91");
  const [otp, setOtp] = useState("");
  const [email, setEmail] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [signupToken, setSignupToken] = useState<string | null>(null);
  const [emailVerificationToken, setEmailVerificationToken] = useState<
    string | null
  >(null);
  const [role, setRole] = useState<"CUSTOMER" | "OWNER" | "BROKER">("CUSTOMER");
  const [searchCity, setSearchCity] = useState("Bengaluru");
  const [listingDraft, setListingDraft] = useState<ListingDraft>(() =>
    createListingDraft(),
  );
  const [listingImages, setListingImages] = useState<string[]>([]);
  const [listingVideos, setListingVideos] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadingVideos, setUploadingVideos] = useState(false);
  const [listingRole, setListingRole] = useState<"OWNER" | "BROKER">("OWNER");
  const [listingEditId, setListingEditId] = useState<string | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [selectedMediaIndex, setSelectedMediaIndex] = useState(0);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("All homes");
  const [listingStep, setListingStep] = useState(1);
  const { width: windowWidth } = useWindowDimensions();
  const detailImageWidth = Math.max(0, windowWidth - 36);
  const filtered = useMemo(
    () =>
      homes.filter((home) => {
        if (tab === "Saved" && !saved.includes(home.id)) return false;
        if (tab !== "Saved" && home.kind !== kind) return false;
        if (filter === "2 BHK" && home.beds !== 2) return false;
        if (
          filter === "Under ₹40k" &&
          !(
            home.kind === "Rent" &&
            Number(home.price.replace(/\D/g, "")) < 40000
          )
        )
          return false;
        if (filter === "Owner listed" && !home.tag.startsWith("Owner"))
          return false;
        return true;
      }),
    [homes, kind, tab, saved, filter],
  );
  const selectedMedia = selected
    ? [
        ...(selected.imageUrls.length
          ? selected.imageUrls
          : selected.image
            ? [selected.image]
            : []
        ).map((uri) => ({ type: "image" as const, uri })),
        ...(selected.videoUrls || []).map((uri) => ({
          type: "video" as const,
          uri,
        })),
      ]
    : [];
  const detailMetrics: { icon: IconName; value: string; label: string }[] =
    selected
      ? [
          {
            icon: "bed-outline",
            value: String(selected.beds),
            label: "Bedrooms",
          },
          {
            icon: "water-outline",
            value: String(selected.baths),
            label: "Bathrooms",
          },
          {
            icon: "sunny-outline",
            value: String(selected.balconies),
            label: "Balconies",
          },
          {
            icon: "expand-outline",
            value: selected.area,
            label: selected.areaType,
          },
        ]
      : [];
  const detailFacts: { icon: IconName; label: string; value: string }[] =
    selected
      ? [
          ...(selected.plotAreaSqft
            ? [
                {
                  icon: "map-outline" as const,
                  label: "Plot area",
                  value: `${selected.plotAreaSqft.toLocaleString("en-IN")} sq ft`,
                },
              ]
            : []),
          ...(selected.floorNumber != null && selected.totalFloors != null
            ? [
                {
                  icon: "business-outline" as const,
                  label: "Floor",
                  value: `${selected.floorNumber} of ${selected.totalFloors}`,
                },
              ]
            : []),
          ...(selected.propertyAge
            ? [
                {
                  icon: "time-outline" as const,
                  label: "Property age",
                  value: selected.propertyAge,
                },
              ]
            : []),
          ...((selected.parkingSpaces ?? 0) > 0
            ? [
                {
                  icon: "car-outline" as const,
                  label: "Parking",
                  value: `${selected.parkingSpaces} ${
                    selected.parkingSpaces === 1 ? "space" : "spaces"
                  }`,
                },
              ]
            : []),
          ...(selected.facing
            ? [
                {
                  icon: "compass-outline" as const,
                  label: "Facing",
                  value: selected.facing,
                },
              ]
            : []),
          ...(selected.overlooking
            ? [
                {
                  icon: "eye-outline" as const,
                  label: "View",
                  value: selected.overlooking,
                },
              ]
            : []),
          ...(selected.furnishing
            ? [
                {
                  icon: "home-outline" as const,
                  label: "Furnishing",
                  value: selected.furnishing,
                },
              ]
            : []),
          ...(selected.flooring
            ? [
                {
                  icon: "layers-outline" as const,
                  label: "Flooring",
                  value: selected.flooring,
                },
              ]
            : []),
        ]
      : [];
  const dealFacts: { icon: IconName; label: string; value: string }[] =
    selected?.kind === "Rent"
      ? [
          ...(selected.securityDeposit
            ? [
                {
                  icon: "cash-outline" as const,
                  label: "Security deposit",
                  value: `₹${Number(selected.securityDeposit).toLocaleString("en-IN")}`,
                },
              ]
            : []),
          ...(selected.maintenance
            ? [
                {
                  icon: "construct-outline" as const,
                  label: "Maintenance",
                  value: `₹${Number(selected.maintenance).toLocaleString("en-IN")} / month`,
                },
              ]
            : []),
          ...(selected.availableFrom
            ? [
                {
                  icon: "calendar-outline" as const,
                  label: "Available from",
                  value: new Date(selected.availableFrom).toLocaleDateString(
                    undefined,
                    { month: "short", day: "numeric", year: "numeric" },
                  ),
                },
              ]
            : []),
          ...(selected.leaseMonths
            ? [
                {
                  icon: "time-outline" as const,
                  label: "Lease",
                  value: `${selected.leaseMonths} months`,
                },
              ]
            : []),
          ...(selected.tenantPreference
            ? [
                {
                  icon: "people-outline" as const,
                  label: "Tenant preference",
                  value: selected.tenantPreference,
                },
              ]
            : []),
        ]
      : selected?.kind === "Sale"
        ? [
            ...(selected.ownershipType
              ? [
                  {
                    icon: "document-text-outline" as const,
                    label: "Ownership",
                    value: selected.ownershipType,
                  },
                ]
              : []),
            ...(selected.areaSqft > 0
              ? [
                  {
                    icon: "pricetag-outline" as const,
                    label: "Price per sq ft",
                    value: `₹${Math.round(
                      Number(selected.price) / selected.areaSqft,
                    ).toLocaleString("en-IN")}`,
                  },
                ]
              : []),
          ]
        : [];
  function updateListingDraft<Key extends keyof ListingDraft>(
    key: Key,
    value: ListingDraft[Key],
  ) {
    setListingDraft((current) => ({ ...current, [key]: value }));
  }
  const toggleAmenity = (amenity: string) => {
    const amenities = listingDraft.amenities.includes(amenity)
      ? listingDraft.amenities.filter((item) => item !== amenity)
      : [...listingDraft.amenities, amenity];
    updateListingDraft("amenities", amenities);
  };

  const loadMyListings = async () => {
    if (!user) return;
    try {
      const result = await api.myListings();
      setMyListings(result.listings);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not load your listings.",
      );
    }
  };
  const loadSubscription = async () => {
    if (!user) return null;
    const result = await api.subscription();
    setSubscriptionInfo(result);
    return result;
  };
  const openListing = async (home: Listing) => {
    setSelectedMediaIndex(0);
    setDescriptionExpanded(false);
    setSelected({ ...home, detailsUnlocked: false });
    try {
      const result = await api.listing(home.id);
      setSelected((current) => (current?.id === home.id ? result.listing : current));
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not load property details.",
      );
    }
  };
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const stored = await SecureStore.getItemAsync("homekind-token");
        if (!stored) return;
        setToken(stored);
        const result = await api.me();
        if (alive) setUser(result.user);
      } catch {
        /* Keep the session if the API is temporarily offline. */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoadError("");
      try {
        if (tab === "Saved") {
          if (!user) {
            setHomes([]);
            return;
          }
          const result = await api.saved();
          if (alive) {
            setHomes(result.listings);
            setSaved(result.listings.map((x) => x.id));
          }
        } else if (tab === "Explore") {
          const locality =
            searchCity && !searchCity.toLowerCase().includes("bengaluru")
              ? searchCity
              : undefined;
          const city = searchCity && !locality ? searchCity : undefined;
          const result = await api.listings({ kind, city, locality });
          if (alive) setHomes(result.listings);
        }
      } catch (error) {
        if (alive) {
          setHomes([]);
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not connect to Homekind API.",
          );
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [kind, tab, searchCity, user]);
  useEffect(() => {
    if (tab === "Profile" && user) loadMyListings();
  }, [tab, user]);
  useEffect(() => {
    if (user) {
      loadSubscription().catch((error) =>
        notify(
          error instanceof Error
            ? error.message
            : "Could not load subscription status.",
        ),
      );
    } else {
      setSubscriptionInfo(null);
    }
  }, [user]);
  useEffect(() => {
    if (tab === "Inbox" && user) {
      api
        .enquiries()
        .then((result) => setEnquiries(result.enquiries))
        .catch((error) =>
          notify(
            error instanceof Error
              ? error.message
              : "Could not load your enquiries.",
          ),
        );
    }
  }, [tab, user]);

  const toggleSaved = async (id: string) => {
    if (!user) {
      openAuth();
      return;
    }
    try {
      if (saved.includes(id)) {
        await api.unsave(id);
        setSaved((current) => current.filter((x) => x !== id));
      } else {
        await api.save(id);
        setSaved((current) => [...current, id]);
      }
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not update saved homes.",
      );
    }
  };
  const notify = (message: string) => Alert.alert("Homekind", message);
  const openAuth = () => {
    setAuthStep("phone");
    setOtp("");
    setEmailOtp("");
    setEmail("");
    setEmailCodeSent(false);
    setFullName("");
    setCompanyName("");
    setSignupToken(null);
    setEmailVerificationToken(null);
    setRole("CUSTOMER");
    setAuthOpen(true);
  };
  const sendListingEnquiry = async (message: string, successMessage: string) => {
    if (!selected) return;
    if (!user) {
      setSelected(null);
      openAuth();
      return;
    }
    try {
      await api.enquiry(selected.id, message);
      notify(successMessage);
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not contact the advertiser.",
      );
    }
  };
  const closeAuth = () => {
    setAuthOpen(false);
    setAuthStep("phone");
    setOtp("");
    setSignupToken(null);
    setEmailVerificationToken(null);
    setEmailOtp("");
    setEmailCodeSent(false);
  };
  const startListing = () => {
    if (!user) {
      openAuth();
      return;
    }
    setListingEditId(null);
    setListingDraft(createListingDraft(searchCity || "Bengaluru"));
    setListingImages([]);
    setListingVideos([]);
    setListingRole(user.role === "BROKER" ? "BROKER" : "OWNER");
    setListingStep(1);
    setFormOpen(true);
  };

  const sendCode = async () => {
    setBusy(true);
    try {
      await api.requestCode(phone.trim());
      setAuthStep("code");
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not send verification code.",
      );
    } finally {
      setBusy(false);
    }
  };
  const completeSignIn = async () => {
    setBusy(true);
    try {
      const result = await api.verifyCode({
        phone: phone.trim(),
        code: otp.trim(),
      });
      if (!result.accountExists) {
        setSignupToken(result.registrationToken);
        setAuthStep("signup");
        return;
      }
      if ("emailVerificationRequired" in result) {
        setEmailVerificationToken(result.emailVerificationToken);
        setEmail(result.user.email || "");
        setEmailOtp("");
        setAuthStep("email");
        if (result.user.email) {
          await api.requestEmailCode(
            result.emailVerificationToken,
            result.user.email,
          );
          setEmailCodeSent(true);
        }
        return;
      }
      await finishAuthentication(result);
      notify(
        `Welcome${result.user.name ? `, ${result.user.name}` : ""}! Your account is verified.`,
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not verify this code.",
      );
    } finally {
      setBusy(false);
    }
  };
  const finishAuthentication = async (result: {
    token: string;
    user: AppUser;
  }) => {
    setToken(result.token);
    await SecureStore.setItemAsync("homekind-token", result.token);
    setUser(result.user);
    closeAuth();
    setOtp("");
    if (tab === "Saved") {
      const savedResult = await api.saved();
      setHomes(savedResult.listings);
      setSaved(savedResult.listings.map((x) => x.id));
    }
  };
  const completeSignup = async () => {
    if (!signupToken) {
      notify("Verify your phone number before creating an account.");
      return;
    }
    setBusy(true);
    try {
      const result = await api.completeSignup(signupToken, {
        name: fullName.trim(),
        email: email.trim(),
        role,
        ...(role === "BROKER" ? { companyName: companyName.trim() } : {}),
      });
      setEmailVerificationToken(result.emailVerificationToken);
      setEmail(result.email);
      setEmailOtp("");
      setEmailCodeSent(true);
      setAuthStep("email");
      notify("Check your email for a six-digit verification code.");
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not create your account.",
      );
    } finally {
      setBusy(false);
    }
  };
  const sendEmailCode = async () => {
    if (!emailVerificationToken) {
      notify("Verify your phone number again to continue.");
      return;
    }
    setBusy(true);
    try {
      await api.requestEmailCode(emailVerificationToken, email.trim());
      setEmailCodeSent(true);
      setEmailOtp("");
      notify("A verification code has been sent to your email.");
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not send email code.",
      );
    } finally {
      setBusy(false);
    }
  };
  const verifyEmail = async () => {
    if (!emailVerificationToken) {
      notify("Verify your phone number again to continue.");
      return;
    }
    setBusy(true);
    try {
      const result = await api.verifyEmailCode(
        emailVerificationToken,
        emailOtp.trim(),
      );
      await finishAuthentication(result);
      notify(
        `Welcome${result.user.name ? `, ${result.user.name}` : ""}! Your account is verified.`,
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not verify this email.",
      );
    } finally {
      setBusy(false);
    }
  };
  const startSubscription = async (planCode: SubscriptionPlan["code"]) => {
    if (!user) {
      openAuth();
      return;
    }
    setSubscriptionBusy(true);
    try {
      const result = await api.startSubscription(planCode);
      await Linking.openURL(result.checkoutUrl);
      await loadSubscription();
      notify("Complete payment in Razorpay, then refresh your subscription status.");
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not start checkout.",
      );
    } finally {
      setSubscriptionBusy(false);
    }
  };
  const refreshSubscription = async () => {
    setSubscriptionBusy(true);
    try {
      const result = await loadSubscription();
      if (result?.active && selected) {
        const listingResult = await api.listing(selected.id);
        setSelected(listingResult.listing);
      }
      notify(
        result?.active
          ? "Your subscription is active. Full listing details are unlocked."
          : "No active subscription was found yet. Complete checkout or try again shortly.",
      );
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not refresh subscription status.",
      );
    } finally {
      setSubscriptionBusy(false);
    }
  };
  const cancelSubscription = () => {
    Alert.alert(
      "Cancel renewal?",
      "Your full listing access will remain available until the end of the current billing period.",
      [
        { text: "Keep subscription", style: "cancel" },
        {
          text: "Cancel renewal",
          style: "destructive",
          onPress: async () => {
            setSubscriptionBusy(true);
            try {
              const result = await api.cancelSubscription();
              setSubscriptionInfo((current) =>
                current ? { ...current, subscription: result.subscription } : current,
              );
              notify("Your subscription will not renew after this billing period.");
            } catch (error) {
              notify(
                error instanceof Error
                  ? error.message
                  : "Could not cancel subscription renewal.",
              );
            } finally {
              setSubscriptionBusy(false);
            }
          },
        },
      ],
    );
  };
  const signOut = async () => {
    setUser(null);
    setSubscriptionInfo(null);
    setToken(null);
    setSaved([]);
    setMyListings([]);
    await SecureStore.deleteItemAsync("homekind-token");
    setTab("Explore");
  };
  const saveListing = async () => {
    setBusy(true);
    try {
      const input = {
        kind: kind === "Rent" ? "RENT" : "SALE",
        propertyType: listingDraft.propertyType.trim(),
        title: listingDraft.title.trim(),
        description: listingDraft.description.trim(),
        city: listingDraft.city.trim(),
        locality: listingDraft.locality.trim(),
        price: Number(listingDraft.price.replace(/[^\d.]/g, "")),
        areaSqft: Number(listingDraft.areaSqft),
        areaType: listingDraft.areaType,
        plotAreaSqft: optionalNumber(listingDraft.plotAreaSqft),
        bedrooms: Number(listingDraft.bedrooms),
        bathrooms: Number(listingDraft.bathrooms),
        balconies: Number(listingDraft.balconies || 0),
        floorNumber: optionalNumber(listingDraft.floorNumber),
        totalFloors: optionalNumber(listingDraft.totalFloors),
        propertyAge: listingDraft.propertyAge.trim() || undefined,
        ownershipType: listingDraft.ownershipType.trim() || undefined,
        facing: listingDraft.facing.trim() || undefined,
        overlooking: listingDraft.overlooking.trim() || undefined,
        flooring: listingDraft.flooring.trim() || undefined,
        furnishing: listingDraft.furnishing.trim() || undefined,
        parkingSpaces: Number(listingDraft.parkingSpaces || 0),
        securityDeposit: optionalNumber(listingDraft.securityDeposit),
        maintenance: optionalNumber(listingDraft.maintenance),
        availableFrom: listingDraft.availableFrom.trim() || undefined,
        leaseMonths: optionalNumber(listingDraft.leaseMonths),
        tenantPreference: listingDraft.tenantPreference.trim() || undefined,
        amenities: listingDraft.amenities,
        imageUrls: listingImages,
        videoUrls: listingVideos,
      };
      if (listingEditId) {
        await api.updateListing(listingEditId, input);
      } else {
        if (user && user.role !== listingRole) {
          const profile = await api.updateMe({ role: listingRole });
          setUser(profile.user);
        }
        await api.createListing(input);
      }
      setFormOpen(false);
      setTab("Profile");
      const result = await api.myListings();
      setMyListings(result.listings);
      notify(
        listingEditId ? "Listing updated." : "Listing submitted for review.",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not save listing.",
      );
    } finally {
      setBusy(false);
    }
  };
  const editListing = (home: Listing) => {
    setListingEditId(home.id);
    setKind(home.kind);
    setListingDraft({
      title: home.title,
      city: home.city,
      locality: home.locality,
      price: home.price,
      propertyType: home.propertyType,
      description: home.description || "",
      areaSqft: String(home.areaSqft),
      areaType: home.areaType,
      plotAreaSqft: home.plotAreaSqft ? String(home.plotAreaSqft) : "",
      bedrooms: String(home.beds),
      bathrooms: String(home.baths),
      balconies: String(home.balconies),
      floorNumber: home.floorNumber === null ? "" : String(home.floorNumber),
      totalFloors: home.totalFloors === null ? "" : String(home.totalFloors),
      propertyAge: home.propertyAge || "",
      ownershipType: home.ownershipType || "",
      facing: home.facing || "",
      overlooking: home.overlooking || "",
      flooring: home.flooring || "",
      furnishing: home.furnishing || "",
      parkingSpaces: String(home.parkingSpaces ?? 0),
      securityDeposit: home.securityDeposit || "",
      maintenance: home.maintenance || "",
      availableFrom: home.availableFrom?.slice(0, 10) || "",
      leaseMonths: home.leaseMonths === null ? "" : String(home.leaseMonths),
      tenantPreference: home.tenantPreference || "",
      amenities: home.amenities || [],
    });
    setListingImages(home.imageUrls);
    setListingVideos(home.videoUrls || []);
    setListingRole(user?.role === "BROKER" ? "BROKER" : "OWNER");
    setListingStep(1);
    setFormOpen(true);
  };
  const pickListingImages = async () => {
    const remaining = MAX_LISTING_IMAGES - listingImages.length;
    if (remaining <= 0) {
      notify(`You can add up to ${MAX_LISTING_IMAGES} photos to a listing.`);
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      notify("Allow photo library access to add listing photos.");
      return;
    }
    const selection = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      base64: true,
      quality: 0.75,
    });
    if (selection.canceled) return;

    setUploadingImages(true);
    try {
      const signature = await api.getUploadSignature("image");
      for (const asset of selection.assets) {
        if (!asset.base64) {
          throw new Error("Could not read one of the selected photos.");
        }
        const uploaded = await api.uploadListingImage(signature, {
          base64: asset.base64,
          mimeType: asset.mimeType || "image/jpeg",
        });
        setListingImages((current) => [...current, uploaded.secureUrl]);
      }
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not upload listing photos.",
      );
    } finally {
      setUploadingImages(false);
    }
  };
  const pickListingVideos = async () => {
    const remaining = MAX_LISTING_VIDEOS - listingVideos.length;
    if (remaining <= 0) {
      notify(`You can add up to ${MAX_LISTING_VIDEOS} videos to a listing.`);
      return;
    }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        notify("Allow photo library access to add listing videos.");
        return;
      }
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        videoMaxDuration: MAX_VIDEO_DURATION_MS / 1000,
      });
      if (selection.canceled) return;
      if (
        selection.assets.some(
          (asset) =>
            (asset.duration !== null &&
              asset.duration !== undefined &&
              asset.duration > MAX_VIDEO_DURATION_MS) ||
            (asset.fileSize !== undefined &&
              asset.fileSize > MAX_VIDEO_SIZE_BYTES),
        )
      ) {
        notify("Each video must be 60 seconds or less and no larger than 100 MB.");
        return;
      }

      setUploadingVideos(true);
      const signature = await api.getUploadSignature("video");
      for (const [index, asset] of selection.assets.entries()) {
        const uploaded = await api.uploadListingVideo(signature, {
          uri: asset.uri,
          fileName: asset.fileName || `listing-video-${Date.now()}-${index}.mp4`,
          mimeType: asset.mimeType || "video/mp4",
          ...(asset.file ? { file: asset.file } : {}),
        });
        setListingVideos((current) => [...current, uploaded.secureUrl]);
      }
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not upload listing videos.",
      );
    } finally {
      setUploadingVideos(false);
    }
  };
  const removeListing = async (id: string) => {
    Alert.alert("Delete listing?", "This permanently deletes your listing.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api.deleteListing(id);
            setMyListings((current) => current.filter((x) => x.id !== id));
            notify("Listing deleted.");
          } catch (error) {
            notify(
              error instanceof Error
                ? error.message
                : "Could not delete listing.",
            );
          }
        },
      },
    ]);
  };
  const changeListingStatus = async (
    home: Listing,
    status: "PAUSED" | "CLOSED",
  ) => {
    try {
      const result = await api.updateListing(home.id, { status });
      setMyListings((current) =>
        current.map((item) => (item.id === home.id ? result.listing : item)),
      );
      notify(`Listing ${status.toLowerCase()}.`);
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not update listing.",
      );
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={s.header}>
        <View style={s.brand}>
          <View style={s.brandMark}>
            <Text style={s.brandMarkText}>h</Text>
          </View>
          <Text style={s.brandText}>homekind</Text>
        </View>
        <Pressable
          style={s.city}
          onPress={() =>
            notify("Bengaluru is a proposed pilot city, pending confirmation.")
          }
        >
          <Text style={s.pin}>⌖</Text>
          <View>
            <Text style={s.cityLabel}>YOUR CITY</Text>
            <Text style={s.cityName}>Bengaluru⌄</Text>
          </View>
        </Pressable>
        <Pressable style={s.avatar} onPress={() => setTab("Profile")}>
          <Text style={s.avatarText}>S</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
      >
        {tab === "Explore" || tab === "Saved" ? (
          <>
            {tab === "Explore" && (
              <View style={s.hero}>
                <Text style={s.eyebrow}>✳ A MORE CONSIDERED WAY TO MOVE</Text>
                <Text style={s.heroTitle}>
                  Find a place{"\n"}that feels{" "}
                  <Text style={s.coral}>right.</Text>
                </Text>
                <Text style={s.heroCopy}>
                  Real homes, real people, and a little more peace of mind.
                </Text>
                <View style={s.searchCard}>
                  <View style={s.segmentRow}>
                    {(["Rent", "Sale"] as Kind[]).map((value) => (
                      <Pressable
                        key={value}
                        onPress={() => {
                          setKind(value);
                          setFilter("All homes");
                        }}
                        style={[s.segment, kind === value && s.segmentActive]}
                      >
                        <Text
                          style={[
                            s.segmentText,
                            kind === value && s.segmentTextActive,
                          ]}
                        >
                          {value === "Sale" ? "Buy" : value}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={s.searchInputRow}>
                    <Text style={s.searchIcon}>⌕</Text>
                    <TextInput
                      accessibilityLabel="Location"
                      value={query}
                      onChangeText={setQuery}
                      placeholder="Area, landmark or pin code"
                      style={s.searchInput}
                      returnKeyType="search"
                      onSubmitEditing={() => setSearchCity(query.trim())}
                    />
                  </View>
                  <View style={s.searchActions}>
                    <Pressable
                      style={s.filterButton}
                      onPress={() =>
                        notify(
                          "Use the quick filters below the search to refine results.",
                        )
                      }
                    >
                      <Text style={s.filterText}>☷ Filters</Text>
                    </Pressable>
                    <Pressable
                      style={[s.searchButton, s.searchActionButton]}
                      onPress={() => {
                        setSearchCity(query.trim());
                        notify(`Searching homes in ${query || "Bengaluru"}`);
                      }}
                    >
                      <Text style={s.searchButtonText}>Show homes →</Text>
                    </Pressable>
                  </View>
                </View>
                <Text style={s.trustLine}>
                  ✳ Every home and advertiser is checked before going live
                </Text>
              </View>
            )}
            <View style={s.section}>
              <View style={s.sectionHeading}>
                <View>
                  <Text style={s.sectionEyebrow}>
                    {tab === "Saved"
                      ? "YOUR SHORTLIST"
                      : "MADE FOR YOUR NEXT CHAPTER"}
                  </Text>
                  <Text style={s.sectionTitle}>
                    {tab === "Saved"
                      ? "Your saved homes"
                      : kind === "Rent"
                        ? "Homes to call yours"
                        : "Places to make your own"}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setFilter("All homes");
                  }}
                >
                  <Text style={s.viewAll}>View all →</Text>
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.chips}
              >
                {["All homes", "2 BHK", "Under ₹40k", "Owner listed"].map(
                  (label) => (
                    <Pressable
                      key={label}
                      onPress={() => setFilter(label)}
                      style={[s.chip, filter === label && s.chipActive]}
                    >
                      <Text
                        style={[
                          s.chipText,
                          filter === label && s.chipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ),
                )}
              </ScrollView>
              {loadError ? (
                <View style={s.empty}>
                  <Text style={s.emptyTitle}>Could not load homes</Text>
                  <Text style={s.emptyCopy}>
                    {loadError}
                    {"\n"}Check the API address in mobile-app/.env
                  </Text>
                </View>
              ) : filtered.length ? (
                <View style={s.grid}>
                  {filtered.map((home) => (
                    <Pressable
                      key={home.id}
                      style={s.card}
                      onPress={() => void openListing(home)}
                    >
                      <View>
                        {home.image ? (
                          <Image
                            source={{ uri: home.image }}
                            style={s.cardImage}
                          />
                        ) : (
                          <View style={[s.cardImage, s.imagePlaceholder]}>
                            <Text style={s.imagePlaceholderText}>Homekind</Text>
                          </View>
                        )}
                        <View style={s.verified}>
                          <Text style={s.verifiedText}>✳ {home.tag}</Text>
                        </View>
                        <Pressable
                          hitSlop={8}
                          style={s.saveButton}
                          onPress={() => toggleSaved(home.id)}
                        >
                          <Text
                            style={[
                              s.heart,
                              saved.includes(home.id) && s.heartSaved,
                            ]}
                          >
                            {saved.includes(home.id) ? "♥" : "♡"}
                          </Text>
                        </Pressable>
                      </View>
                      <View style={s.cardBody}>
                        <View style={s.cardMeta}>
                          <Text style={s.kindLabel}>
                            {home.kind.toUpperCase()}
                          </Text>
                          <Text style={s.fresh}>● {home.updated}</Text>
                        </View>
                        <Text numberOfLines={2} style={s.cardTitle}>
                          {home.title}
                        </Text>
                        <Text numberOfLines={1} style={s.locality}>
                          {home.locality}
                        </Text>
                        <View style={s.cardBottom}>
                          <Text style={s.price}>{home.priceLabel}</Text>
                          <Text style={s.facts}>
                            {home.beds} bd · {home.baths} ba
                          </Text>
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View style={s.empty}>
                  <Text style={s.emptyIcon}>{tab === "Saved" ? "♡" : "⌕"}</Text>
                  <Text style={s.emptyTitle}>
                    {tab === "Saved"
                      ? "Your shortlist starts here"
                      : "No homes match just yet"}
                  </Text>
                  <Text style={s.emptyCopy}>
                    Save a place you love or try another filter.
                  </Text>
                </View>
              )}
            </View>
            {tab === "Explore" && (
              <Pressable
                style={s.promise}
                onPress={() =>
                  notify(
                    "Advertisers verify identity and authority. Listing availability is reconfirmed regularly. These checks are not a legal guarantee.",
                  )
                }
              >
                <Text style={s.promiseIcon}>✳</Text>
                <View style={s.promiseCopy}>
                  <Text style={s.promiseTitle}>
                    Less wondering. More knowing.
                  </Text>
                  <Text style={s.promiseText}>
                    Listings are reviewed and availability is reconfirmed.
                  </Text>
                </View>
                <Text style={s.arrow}>→</Text>
              </Pressable>
            )}
          </>
        ) : tab === "Inbox" ? (
          <View style={s.profileScreen}>
            <Text style={s.sectionEyebrow}>YOUR CONVERSATIONS</Text>
            <Text style={s.sectionTitle}>Inbox</Text>
            {!user ? (
              <Pressable style={s.empty} onPress={openAuth}>
                <Text style={s.emptyTitle}>
                  Sign in to see your conversations
                </Text>
                <Text style={s.emptyCopy}>
                  Enquire about a home to start a conversation.
                </Text>
              </Pressable>
            ) : enquiries.length ? (
              enquiries.map((item) => (
                <View key={item.id} style={s.manageCard}>
                  <Text style={s.manageTitle}>{item.listing.title}</Text>
                  <Text style={s.manageMeta}>
                    {item.listing.locality} ·{" "}
                    {new Date(item.createdAt).toLocaleDateString()}
                  </Text>
                  <Text style={s.profileCopy}>{item.message}</Text>
                </View>
              ))
            ) : (
              <View style={s.empty}>
                <Text style={s.emptyIcon}>▤</Text>
                <Text style={s.emptyTitle}>No enquiries yet</Text>
                <Text style={s.emptyCopy}>
                  Enquire about a home to start a conversation.
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={s.profileScreen}>
            <Text style={s.sectionEyebrow}>YOUR HOMEKIND ACCOUNT</Text>
            <Text style={s.sectionTitle}>
              {user
                ? `Welcome${user.name ? `, ${user.name}` : ""}`
                : "Welcome to Homekind"}
            </Text>
            <Text style={s.profileCopy}>
              {user
                ? user.phone
                : "Sign in with your phone to save homes, enquire, and manage listings."}
            </Text>
            {user ? (
              <>
                <View style={s.verificationCard}>
                  <Text style={s.verificationTitle}>Phone verified</Text>
                  <Text style={s.verificationText}>
                    {user.phoneVerifiedAt
                      ? "Verified · " + user.phone
                      : "Verification needed"}
                  </Text>
                </View>
                <View style={s.verificationCard}>
                  <Text style={s.verificationTitle}>Email verification</Text>
                  <Text style={s.verificationText}>
                    {user.emailVerifiedAt
                      ? `Verified · ${user.email}`
                      : "Email verification is required to unlock listing details."}
                  </Text>
                </View>
                <View style={s.subscriptionCard}>
                  <Text style={s.verificationTitle}>Listing access subscription</Text>
                  <Text style={s.verificationText}>
                    {subscriptionInfo?.active
                      ? `${subscriptionInfo.subscription?.cancelAtPeriodEnd ? "Scheduled to end" : "Active"}${subscriptionInfo.subscription?.currentPeriodEndsAt ? ` ${subscriptionInfo.subscription.cancelAtPeriodEnd ? "on" : "until"} ${new Date(subscriptionInfo.subscription.currentPeriodEndsAt).toLocaleDateString()}` : ""}. Full details and owner contact are unlocked.`
                      : subscriptionInfo?.subscription
                        ? `Payment status: ${subscriptionInfo.subscription.status}. Complete checkout or refresh below.`
                        : "Choose a quarterly or half-year plan to unlock complete listings and owner contact options."}
                  </Text>
                  {subscriptionInfo?.active ? (
                    <>
                      <Pressable
                        style={s.subscriptionRefresh}
                        disabled={subscriptionBusy}
                        onPress={refreshSubscription}
                      >
                        <Text style={s.manageAction}>
                          {subscriptionBusy ? "Checking…" : "Refresh subscription"}
                        </Text>
                      </Pressable>
                      {!subscriptionInfo.subscription?.cancelAtPeriodEnd && (
                        <Pressable
                          style={s.subscriptionRefresh}
                          disabled={subscriptionBusy}
                          onPress={cancelSubscription}
                        >
                          <Text style={s.manageAction}>Cancel renewal</Text>
                        </Pressable>
                      )}
                    </>
                  ) : subscriptionInfo?.plans.map((plan) => (
                    <Pressable
                      key={plan.code}
                      disabled={subscriptionBusy}
                      style={s.subscriptionPlanButton}
                      onPress={() => startSubscription(plan.code)}
                    >
                      <Text style={s.detailPlanTitle}>
                        {plan.label} · ₹{plan.amount}
                      </Text>
                      <Text style={s.detailPlanAction}>
                        {subscriptionBusy ? "Opening…" : "Subscribe"}
                      </Text>
                    </Pressable>
                  ))}
                  {!subscriptionInfo && (
                    <Pressable
                      style={s.subscriptionRefresh}
                      disabled={subscriptionBusy}
                      onPress={() =>
                        loadSubscription().catch((error) =>
                          notify(
                            error instanceof Error
                              ? error.message
                              : "Could not load subscription options.",
                          ),
                        )
                      }
                    >
                      <Text style={s.manageAction}>Load subscription options</Text>
                    </Pressable>
                  )}
                  {subscriptionInfo?.subscription && !subscriptionInfo.active && (
                    <Pressable
                      style={s.subscriptionRefresh}
                      disabled={subscriptionBusy}
                      onPress={refreshSubscription}
                    >
                      <Text style={s.manageAction}>I’ve completed payment · refresh</Text>
                    </Pressable>
                  )}
                </View>
                {user.role === "BROKER" && user.companyName && (
                  <Text style={s.manageMeta}>
                    Brokerage: {user.companyName}
                  </Text>
                )}
                <Text style={s.fieldLabel}>Account role</Text>
                <View style={s.roleRow}>
                  {(["CUSTOMER", "OWNER", "BROKER"] as const).map((value) => (
                    <Pressable
                      key={value}
                      style={[
                        s.roleChip,
                        user.role === value && s.roleChipActive,
                      ]}
                      onPress={async () => {
                        try {
                          const result = await api.updateMe({ role: value });
                          setUser(result.user);
                          setRole(value);
                          notify("Account role updated.");
                        } catch (error) {
                          notify(
                            error instanceof Error
                              ? error.message
                              : "Could not update role.",
                          );
                        }
                      }}
                    >
                      <Text
                        style={[
                          s.roleChipText,
                          user.role === value && s.roleChipTextActive,
                        ]}
                      >
                        {value === "CUSTOMER"
                          ? "Customer"
                          : value === "OWNER"
                            ? "Owner"
                            : "Broker"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {user.role === "BROKER" && (
                  <View style={s.verificationCard}>
                    <Text style={s.verificationText}>
                      {user.brokerVerifiedAt
                        ? "Broker verified."
                        : "Broker credentials need admin review before listings can publish."}
                    </Text>
                  </View>
                )}
                <Text style={[s.sectionTitle, s.myListingHeading]}>
                  My listings
                </Text>
                {myListings.length ? (
                  myListings.map((home) => (
                    <View key={home.id} style={s.manageCard}>
                      <Text style={s.manageTitle}>{home.title}</Text>
                      <Text style={s.manageMeta}>
                        {home.status} · {home.locality} · {home.priceLabel}
                      </Text>
                      {home.status === "ACTIVE" && (
                        <Text style={s.manageMeta}>
                          {home.viewCount ?? 0} unique viewer
                          {(home.viewCount ?? 0) === 1 ? "" : "s"}
                        </Text>
                      )}
                      {home.rejectionReason && (
                        <Text style={s.manageMeta}>
                          Review note: {home.rejectionReason}
                        </Text>
                      )}
                      <View style={s.manageActions}>
                        <Pressable onPress={() => editListing(home)}>
                          <Text style={s.manageAction}>Edit</Text>
                        </Pressable>
                        {home.status === "ACTIVE" && (
                          <Pressable
                            onPress={() => changeListingStatus(home, "PAUSED")}
                          >
                            <Text style={s.manageAction}>Pause</Text>
                          </Pressable>
                        )}
                        <Pressable onPress={() => removeListing(home.id)}>
                          <Text style={[s.manageAction, s.deleteAction]}>
                            Delete
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={s.emptyCopy}>
                    You have not listed a home yet.
                  </Text>
                )}
                <Pressable style={s.secondaryButton} onPress={signOut}>
                  <Text style={s.secondaryText}>Sign out</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={s.verificationCard}>
                  <Text style={s.verificationTitle}>
                    Phone and email verification
                  </Text>
                  <Text style={s.verificationText}>
                    Verify your phone and email to sign in, unlock complete
                    listings, and contact advertisers.
                  </Text>
                </View>
                <Pressable
                  style={s.searchButton}
                  onPress={openAuth}
                >
                  <Text style={s.searchButtonText}>Continue with phone</Text>
                </Pressable>
              </>
            )}
          </View>
        )}
      </ScrollView>

      <View style={s.tabBar}>
        {(["Explore", "Saved", "List", "Inbox", "Profile"] as const).map(
          (item) => (
            <Pressable
              key={item}
              style={s.tabItem}
              onPress={() => {
                if (item === "List") {
                  startListing();
                  return;
                }
                if ((item === "Saved" || item === "Inbox") && !user) {
                  openAuth();
                  return;
                }
                setTab(item);
              }}
            >
              <Text
                style={[
                  s.tabIcon,
                  (tab === item || item === "List") && s.tabSelected,
                ]}
              >
                {item === "Explore"
                  ? "⌕"
                  : item === "Saved"
                    ? "♡"
                    : item === "List"
                      ? "＋"
                      : item === "Inbox"
                        ? "▤"
                        : "◯"}
              </Text>
              <Text style={[s.tabLabel, tab === item && s.tabLabelSelected]}>
                {item === "List" ? "List a home" : item}
              </Text>
            </Pressable>
          ),
        )}
      </View>

      <Modal
        visible={!!selected}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelected(null)}
      >
        {selected && (
          <SafeAreaView style={s.modalPage}>
            <ScrollView contentContainerStyle={s.detailScrollContent}>
              <View style={s.detailTopBar}>
                <View style={s.detailBrand}>
                  <Text style={s.detailEyebrow}>HOMEKIND · VERIFIED HOMES</Text>
                  <Text style={s.detailUpdated}>{selected.updated}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close property details"
                  style={s.detailCloseButton}
                  onPress={() => setSelected(null)}
                >
                  <Ionicons name="close" size={20} color={C.ink} />
                </Pressable>
              </View>

              <View style={s.detailHero}>
                {selectedMedia.length ? (
                  <ScrollView
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    style={s.detailGallery}
                    onMomentumScrollEnd={(event) =>
                      setSelectedMediaIndex(
                        Math.round(
                          event.nativeEvent.contentOffset.x / detailImageWidth,
                        ),
                      )
                    }
                  >
                    {selectedMedia.slice(0, 3).map((media, index) =>
                      media.type === "video" ? (
                        <ListingVideo
                          key={media.uri}
                          uri={media.uri}
                          style={[
                            s.detailImage,
                            s.detailHeroImage,
                            { width: detailImageWidth },
                          ]}
                        />
                      ) : (
                        <Image
                          key={media.uri}
                          source={{ uri: media.uri }}
                          style={[
                            s.detailImage,
                            s.detailHeroImage,
                            { width: detailImageWidth },
                          ]}
                          resizeMode="cover"
                          accessibilityLabel={`Property photo ${index + 1}`}
                        />
                      ),
                    )}
                  </ScrollView>
                ) : (
                  <View
                    style={[
                      s.detailImage,
                      s.detailHeroImage,
                      s.imagePlaceholder,
                    ]}
                  />
                )}
                <View style={s.detailHeroTop}>
                  <View style={s.detailTrustBadge}>
                    <Ionicons
                      name="checkmark-circle"
                      size={14}
                      color={C.green}
                    />
                    <Text style={s.detailTrustText}>{selected.tag}</Text>
                  </View>
                </View>
                {selectedMedia.length > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Open property photos and videos"
                    style={s.detailMediaCounter}
                    onPress={() => setGalleryOpen(true)}
                  >
                    <Ionicons name="images-outline" size={14} color={C.white} />
                    <Text style={s.detailMediaCounterText}>
                      {Math.min(selectedMediaIndex + 1, selectedMedia.length)} /{" "}
                      {Math.min(selectedMedia.length, 3)}
                    </Text>
                  </Pressable>
                )}
              </View>

              <View style={s.detailIntro}>
                <View style={s.detailTagRow}>
                  <View style={s.detailKindBadge}>
                    <Ionicons
                      name={
                        selected.kind === "Rent" ? "home-outline" : "key-outline"
                      }
                      size={13}
                      color={C.green}
                    />
                    <Text style={s.detailKindText}>
                      FOR {selected.kind.toUpperCase()}
                    </Text>
                  </View>
                  <View style={s.detailPropertyTypeBadge}>
                    <Text style={s.detailPropertyTypeText}>
                      {selected.propertyType}
                    </Text>
                  </View>
                </View>
                <Text style={s.detailTitle}>{selected.title}</Text>
                <View style={s.detailLocationRow}>
                  <Ionicons
                    name="location-outline"
                    size={15}
                    color={C.muted}
                  />
                  <Text style={s.detailLocationText}>
                    {selected.locality}, {selected.city}
                  </Text>
                </View>
              </View>

              <View style={s.detailPriceCard}>
                <View style={s.detailPriceCopy}>
                  <Text style={s.detailPriceLabel}>
                    {selected.kind === "Rent" ? "MONTHLY RENT" : "ASKING PRICE"}
                  </Text>
                  <Text style={s.detailPrice}>{selected.priceLabel}</Text>
                </View>
                <View style={s.detailPriceIcon}>
                  <Ionicons
                    name={selected.kind === "Rent" ? "calendar-outline" : "pricetag-outline"}
                    size={22}
                    color={C.green}
                  />
                </View>
              </View>

              <View style={s.detailSection}>
                <View style={s.detailSectionHeading}>
                  <View>
                    <Text style={s.detailSectionTitle}>At a glance</Text>
                    <Text style={s.detailSectionHint}>
                      The essentials, all in one place
                    </Text>
                  </View>
                  <Ionicons name="sparkles-outline" size={20} color={C.green} />
                </View>
                <View style={s.detailMetricGrid}>
                  {detailMetrics.map((metric) => (
                    <DetailMetric key={metric.label} {...metric} />
                  ))}
                </View>
              </View>

              {selected.detailsUnlocked && detailFacts.length > 0 && (
                <View style={s.detailSection}>
                  <Text style={s.detailSectionTitle}>Property details</Text>
                  <View style={s.detailFactGrid}>
                    {detailFacts.map((fact) => (
                      <DetailFact key={fact.label} {...fact} />
                    ))}
                  </View>
                </View>
              )}

              {selected.detailsUnlocked && dealFacts.length > 0 && (
                <View style={s.detailDealCard}>
                  <View style={s.detailSectionHeading}>
                    <View style={s.detailDealIcon}>
                      <Ionicons
                        name={selected.kind === "Rent" ? "wallet-outline" : "document-text-outline"}
                        size={18}
                        color={C.green}
                      />
                    </View>
                    <View style={s.detailDealHeadingCopy}>
                      <Text style={s.detailSectionTitle}>
                        {selected.kind === "Rent"
                          ? "Rent and availability"
                          : "Price and ownership"}
                      </Text>
                      <Text style={s.detailSectionHint}>
                        {selected.kind === "Rent"
                          ? "Plan your move with confidence"
                          : "A little more clarity before you buy"}
                      </Text>
                    </View>
                  </View>
                  <View style={s.detailFactGrid}>
                    {dealFacts.map((fact) => (
                      <DetailFact key={fact.label} {...fact} />
                    ))}
                  </View>
                </View>
              )}

              {selected.detailsUnlocked && !!selected.amenities?.length && (
                <View style={s.detailSection}>
                  <View style={s.detailSectionHeading}>
                    <View>
                      <Text style={s.detailSectionTitle}>Amenities</Text>
                      <Text style={s.detailSectionHint}>
                        Included with this home
                      </Text>
                    </View>
                    <Ionicons name="grid-outline" size={20} color={C.green} />
                  </View>
                  <View style={s.detailAmenityGrid}>
                    {selected.amenities?.map((amenity) => (
                      <View key={amenity} style={s.detailAmenityCard}>
                        <View style={s.detailAmenityIcon}>
                          <Ionicons
                            name={amenityIcon(amenity)}
                            size={17}
                            color={C.green}
                          />
                        </View>
                        <Text style={s.detailAmenityText}>{amenity}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {selected.detailsUnlocked ? (
                <>
                  <View style={s.detailAboutCard}>
                    <View style={s.detailSectionHeading}>
                      <View style={s.detailAboutIcon}>
                        <Ionicons name="reader-outline" size={18} color={C.green} />
                      </View>
                      <View style={s.detailDealHeadingCopy}>
                        <Text style={s.detailSectionTitle}>About this home</Text>
                        <Text style={s.detailSectionHint}>
                          A note from the owner or broker
                        </Text>
                      </View>
                    </View>
                    <Text
                      numberOfLines={descriptionExpanded ? undefined : 4}
                      style={s.detailDescription}
                    >
                      {selected.description ||
                        "A calm, well-kept home with thoughtful natural light and easy access to nearby essentials."}
                    </Text>
                    {(selected.description?.length || 0) > 140 && (
                      <Pressable
                        style={s.detailReadMore}
                        onPress={() =>
                          setDescriptionExpanded((expanded) => !expanded)
                        }
                      >
                        <Text style={s.detailReadMoreText}>
                          {descriptionExpanded ? "Show less" : "Read full description"}
                        </Text>
                        <Ionicons
                          name={
                            descriptionExpanded
                              ? "chevron-up-outline"
                              : "chevron-down-outline"
                          }
                          size={14}
                          color={C.green}
                        />
                      </Pressable>
                    )}
                  </View>
                  {selected.advertiser && (
                    <View style={s.detailContactCard}>
                      <Text style={s.detailSectionTitle}>Contact advertiser</Text>
                      <Text style={s.detailSectionHint}>
                        Your subscription includes direct contact options.
                      </Text>
                      <View style={s.detailContactActions}>
                        {[
                          {
                            label: "Call",
                            icon: "call-outline" as const,
                            url: `tel:${selected.advertiser.phone}`,
                          },
                          {
                            label: "WhatsApp",
                            icon: "logo-whatsapp" as const,
                            url: `https://wa.me/${selected.advertiser.phone.replace(/\D/g, "")}`,
                          },
                          ...(selected.advertiser.email
                            ? [
                                {
                                  label: "Email",
                                  icon: "mail-outline" as const,
                                  url: `mailto:${selected.advertiser.email}`,
                                },
                              ]
                            : []),
                        ].map((action) => (
                          <Pressable
                            key={action.label}
                            style={s.detailContactAction}
                            onPress={() =>
                              Linking.openURL(action.url).catch(() =>
                                notify(`Could not open ${action.label.toLowerCase()}.`),
                              )
                            }
                          >
                            <Ionicons name={action.icon} size={16} color={C.green} />
                            <Text style={s.detailContactText}>{action.label}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}
                </>
              ) : (
                <View style={s.detailUnlockCard}>
                  <View style={s.detailSectionHeading}>
                    <View style={s.detailAboutIcon}>
                      <Ionicons name="lock-closed-outline" size={18} color={C.green} />
                    </View>
                    <View style={s.detailDealHeadingCopy}>
                      <Text style={s.detailSectionTitle}>Unlock this home</Text>
                      <Text style={s.detailSectionHint}>
                        Full property details and direct owner contact are for subscribers. Owners see aggregate viewer counts, not identities.
                      </Text>
                    </View>
                  </View>
                  {!user ? (
                    <Pressable style={s.searchButton} onPress={openAuth}>
                      <Text style={s.searchButtonText}>
                        Verify your email to continue
                      </Text>
                    </Pressable>
                  ) : subscriptionInfo?.active ? (
                    <Pressable
                      style={s.secondaryButton}
                      onPress={refreshSubscription}
                    >
                      <Text style={s.secondaryText}>Refresh access</Text>
                    </Pressable>
                  ) : subscriptionInfo?.plans.length ? (
                    <View style={s.detailPlanList}>
                      {subscriptionInfo.plans.map((plan) => (
                        <Pressable
                          key={plan.code}
                          disabled={subscriptionBusy}
                          style={[
                            s.detailPlanButton,
                            subscriptionBusy && s.disabledButton,
                          ]}
                          onPress={() => startSubscription(plan.code)}
                        >
                          <Text style={s.detailPlanTitle}>
                            {plan.label} · ₹{plan.amount}
                          </Text>
                          <Text style={s.detailPlanAction}>
                            {subscriptionBusy ? "Opening…" : "Subscribe"}
                          </Text>
                        </Pressable>
                      ))}
                      <Pressable
                        disabled={subscriptionBusy}
                        style={s.authBackButton}
                        onPress={refreshSubscription}
                      >
                        <Text style={s.manageAction}>
                          {subscriptionBusy
                            ? "Checking…"
                            : "I’ve completed payment · refresh"}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text style={s.verificationText}>
                      Loading subscription options…
                    </Text>
                  )}
                </View>
              )}
            </ScrollView>
            <View style={s.detailActionBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  saved.includes(selected.id)
                    ? "Remove from saved homes"
                    : "Save this home"
                }
                style={s.detailSaveAction}
                onPress={() => toggleSaved(selected.id)}
              >
                <Ionicons
                  name={saved.includes(selected.id) ? "heart" : "heart-outline"}
                  size={21}
                  color={saved.includes(selected.id) ? C.coral : C.green}
                />
              </Pressable>
              {selected.detailsUnlocked ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    style={s.detailAskAction}
                    onPress={() =>
                      sendListingEnquiry(
                        "I would like to ask about this home.",
                        "Question sent to the advertiser.",
                      )
                    }
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={17}
                      color={C.green}
                    />
                    <Text style={s.detailAskText}>Ask</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={s.detailPrimaryAction}
                    onPress={() =>
                      sendListingEnquiry(
                        "I would like to request a viewing.",
                        "Viewing request sent.",
                      )
                    }
                  >
                    <Ionicons name="calendar-outline" size={17} color={C.white} />
                    <Text style={s.detailPrimaryActionText}>Request viewing</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  style={s.detailPrimaryAction}
                  onPress={() => {
                    if (!user) openAuth();
                    else if (!subscriptionInfo?.active) {
                      void loadSubscription().catch((error) =>
                        notify(
                          error instanceof Error
                            ? error.message
                            : "Could not load subscription options.",
                        ),
                      );
                    } else void refreshSubscription();
                  }}
                >
                  <Ionicons name="lock-open-outline" size={17} color={C.white} />
                  <Text style={s.detailPrimaryActionText}>Unlock details</Text>
                </Pressable>
              )}
            </View>
          </SafeAreaView>
        )}
      </Modal>

      <Modal
        visible={galleryOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setGalleryOpen(false)}
      >
        <SafeAreaView style={s.modalPage}>
          <View style={[s.modalTop, s.galleryHeader]}>
            <Text style={s.sectionTitle}>Photos and videos</Text>
            <Pressable onPress={() => setGalleryOpen(false)}>
              <Text style={s.close}>×</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.galleryGrid}>
            {selectedMedia.map((media, index) => (
              <View key={`${media.uri}-${index}`} style={s.galleryItem}>
                {media.type === "video" ? (
                  <ListingVideo uri={media.uri} style={s.galleryImage} />
                ) : (
                  <Image
                    source={{ uri: media.uri }}
                    style={s.galleryImage}
                    resizeMode="cover"
                  />
                )}
                <Text style={s.galleryImageLabel}>
                  {media.type === "video" ? "Video" : "Photo"} {index + 1} of{" "}
                  {selectedMedia.length}
                </Text>
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={formOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setFormOpen(false)}
      >
        <SafeAreaView style={s.modalPage}>
          <ScrollView contentContainerStyle={s.modalContent}>
            <View style={s.modalTop}>
              <Text style={s.sectionEyebrow}>
                YOUR NEXT CHAPTER STARTS HERE
              </Text>
              <Pressable onPress={() => setFormOpen(false)}>
                <Text style={s.close}>×</Text>
              </Pressable>
            </View>
            <Text style={s.detailTitle}>
              {listingStep === 1 ? "Property details" : "Photos and review"}
            </Text>
            <Text style={s.profileCopy}>
              {listingStep === 1
                ? "Add the details renters or buyers need to make an informed choice."
                : "Add property photos or a short walkthrough video, then confirm the advertiser details."}
            </Text>
            <View style={s.stepTrack}>
              <View style={s.stepDone} />
              <View style={[s.stepDot, listingStep > 1 && s.stepDone]} />
            </View>
            {listingStep === 1 ? (
              <>
                <Text style={s.fieldLabel}>Listing type</Text>
                <View style={s.segmentRow}>
                  <Pressable
                    style={[s.segment, kind === "Rent" && s.segmentActive]}
                    onPress={() => setKind("Rent")}
                  >
                    <Text style={s.segmentText}>Rent out</Text>
                  </Pressable>
                  <Pressable
                    style={[s.segment, kind === "Sale" && s.segmentActive]}
                    onPress={() => setKind("Sale")}
                  >
                    <Text style={s.segmentText}>Sell</Text>
                  </Pressable>
                </View>
                <Text style={s.fieldLabel}>Listing title</Text>
                <TextInput
                  value={listingDraft.title}
                  onChangeText={(value) => updateListingDraft("title", value)}
                  placeholder="e.g. Bright 2 BHK near Indiranagar"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Property type</Text>
                <TextInput
                  value={listingDraft.propertyType}
                  onChangeText={(value) =>
                    updateListingDraft("propertyType", value)
                  }
                  placeholder="Apartment, independent house, villa…"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Description</Text>
                <TextInput
                  value={listingDraft.description}
                  onChangeText={(value) =>
                    updateListingDraft("description", value)
                  }
                  placeholder="Describe the home, its condition, and what makes it special"
                  multiline
                  maxLength={3000}
                  textAlignVertical="top"
                  style={[s.formInput, s.descriptionInput]}
                />
                <Text style={s.fieldLabel}>City</Text>
                <TextInput
                  value={listingDraft.city}
                  onChangeText={(value) => updateListingDraft("city", value)}
                  placeholder="City"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Locality</Text>
                <TextInput
                  value={listingDraft.locality}
                  onChangeText={(value) =>
                    updateListingDraft("locality", value)
                  }
                  placeholder="e.g. Indiranagar"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>
                  {kind === "Rent" ? "Monthly rent" : "Expected price"}
                </Text>
                <TextInput
                  value={listingDraft.price}
                  onChangeText={(value) => updateListingDraft("price", value)}
                  placeholder="₹"
                  keyboardType="numeric"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Area measurement</Text>
                <View style={s.roleRow}>
                  {(["Carpet", "Built-up", "Super built-up"] as const).map(
                    (value) => (
                      <Pressable
                        key={value}
                        style={[
                          s.roleChip,
                          listingDraft.areaType === value && s.roleChipActive,
                        ]}
                        onPress={() =>
                          updateListingDraft("areaType", value)
                        }
                      >
                        <Text
                          style={[
                            s.roleChipText,
                            listingDraft.areaType === value &&
                              s.roleChipTextActive,
                          ]}
                        >
                          {value}
                        </Text>
                      </Pressable>
                    ),
                  )}
                </View>
                <Text style={s.fieldLabel}>Built-up / carpet area (sq ft)</Text>
                <TextInput
                  value={listingDraft.areaSqft}
                  onChangeText={(value) =>
                    updateListingDraft("areaSqft", value)
                  }
                  placeholder="Area in square feet"
                  keyboardType="numeric"
                  style={s.formInput}
                />
                {kind === "Sale" && (
                  <>
                    <Text style={s.fieldLabel}>Plot area (sq ft), if applicable</Text>
                    <TextInput
                      value={listingDraft.plotAreaSqft}
                      onChangeText={(value) =>
                        updateListingDraft("plotAreaSqft", value)
                      }
                      placeholder="Plot area"
                      keyboardType="numeric"
                      style={s.formInput}
                    />
                  </>
                )}
                <Text style={s.fieldLabel}>Configuration</Text>
                <View style={s.numericRow}>
                  {(
                    [
                      ["Bedrooms", "bedrooms"],
                      ["Bathrooms", "bathrooms"],
                      ["Balconies", "balconies"],
                    ] as const
                  ).map(([label, field]) => (
                    <View key={field} style={s.numericField}>
                      <Text style={s.numericLabel}>{label}</Text>
                      <TextInput
                        value={listingDraft[field]}
                        onChangeText={(value) =>
                          updateListingDraft(field, value)
                        }
                        keyboardType="numeric"
                        style={s.formInput}
                      />
                    </View>
                  ))}
                </View>
                {kind === "Sale" ? (
                  <>
                    <Text style={s.fieldLabel}>Ownership type</Text>
                    <TextInput
                      value={listingDraft.ownershipType}
                      onChangeText={(value) =>
                        updateListingDraft("ownershipType", value)
                      }
                      placeholder="Freehold, leasehold, etc."
                      style={s.formInput}
                    />
                  </>
                ) : (
                  <>
                    <Text style={s.fieldLabel}>Security deposit</Text>
                    <TextInput
                      value={listingDraft.securityDeposit}
                      onChangeText={(value) =>
                        updateListingDraft("securityDeposit", value)
                      }
                      placeholder="₹"
                      keyboardType="numeric"
                      style={s.formInput}
                    />
                    <Text style={s.fieldLabel}>Monthly maintenance</Text>
                    <TextInput
                      value={listingDraft.maintenance}
                      onChangeText={(value) =>
                        updateListingDraft("maintenance", value)
                      }
                      placeholder="₹"
                      keyboardType="numeric"
                      style={s.formInput}
                    />
                    <Text style={s.fieldLabel}>Available from (YYYY-MM-DD)</Text>
                    <TextInput
                      value={listingDraft.availableFrom}
                      onChangeText={(value) =>
                        updateListingDraft("availableFrom", value)
                      }
                      placeholder="2026-12-31"
                      style={s.formInput}
                    />
                    <Text style={s.fieldLabel}>Lease duration (months)</Text>
                    <TextInput
                      value={listingDraft.leaseMonths}
                      onChangeText={(value) =>
                        updateListingDraft("leaseMonths", value)
                      }
                      keyboardType="numeric"
                      style={s.formInput}
                    />
                    <Text style={s.fieldLabel}>Tenant preference</Text>
                    <TextInput
                      value={listingDraft.tenantPreference}
                      onChangeText={(value) =>
                        updateListingDraft("tenantPreference", value)
                      }
                      placeholder="Optional"
                      style={s.formInput}
                    />
                  </>
                )}
                <Text style={s.fieldLabel}>Building and finish</Text>
                <View style={s.numericRow}>
                  {(
                    [
                      ["Floor number", "floorNumber"],
                      ["Total floors", "totalFloors"],
                      ["Parking spaces", "parkingSpaces"],
                    ] as const
                  ).map(([label, field]) => (
                    <View key={field} style={s.numericField}>
                      <Text style={s.numericLabel}>{label}</Text>
                      <TextInput
                        value={listingDraft[field]}
                        onChangeText={(value) =>
                          updateListingDraft(field, value)
                        }
                        keyboardType="numeric"
                        style={s.formInput}
                      />
                    </View>
                  ))}
                </View>
                <Text style={s.fieldLabel}>Property age</Text>
                <TextInput
                  value={listingDraft.propertyAge}
                  onChangeText={(value) =>
                    updateListingDraft("propertyAge", value)
                  }
                  placeholder="e.g. 1–5 years"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Facing</Text>
                <TextInput
                  value={listingDraft.facing}
                  onChangeText={(value) => updateListingDraft("facing", value)}
                  placeholder="e.g. East"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Overlooking</Text>
                <TextInput
                  value={listingDraft.overlooking}
                  onChangeText={(value) =>
                    updateListingDraft("overlooking", value)
                  }
                  placeholder="e.g. Park, road, garden"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Flooring</Text>
                <TextInput
                  value={listingDraft.flooring}
                  onChangeText={(value) =>
                    updateListingDraft("flooring", value)
                  }
                  placeholder="e.g. Marble"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Furnishing</Text>
                <TextInput
                  value={listingDraft.furnishing}
                  onChangeText={(value) =>
                    updateListingDraft("furnishing", value)
                  }
                  placeholder="Unfurnished, semi-furnished, furnished"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Amenities</Text>
                <View style={s.amenityList}>
                  {AMENITY_OPTIONS.map((amenity) => {
                    const active = listingDraft.amenities.includes(amenity);
                    return (
                      <Pressable
                        key={amenity}
                        style={[s.amenityTag, active && s.amenityTagActive]}
                        onPress={() => toggleAmenity(amenity)}
                      >
                        <Text
                          style={[
                            s.amenityText,
                            active && s.amenityTextActive,
                          ]}
                        >
                          {amenity}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : (
              <>
                <Text style={s.fieldLabel}>
                  Photos ({listingImages.length}/{MAX_LISTING_IMAGES})
                </Text>
                <Text style={s.verificationText}>
                  Add clear photos of the rooms, exterior, and shared amenities.
                </Text>
                <Pressable
                  disabled={
                    uploadingImages ||
                    listingImages.length >= MAX_LISTING_IMAGES
                  }
                  style={[
                    s.secondaryButton,
                    (uploadingImages ||
                      listingImages.length >= MAX_LISTING_IMAGES) &&
                      s.disabledButton,
                  ]}
                  onPress={pickListingImages}
                >
                  <Text style={s.secondaryText}>
                    {uploadingImages
                      ? "Uploading photos…"
                      : listingImages.length
                        ? "Add more photos"
                        : "Choose photos"}
                  </Text>
                </Pressable>
                {!!listingImages.length && (
                  <View style={s.photoList}>
                    {listingImages.map((image, index) => (
                      <View key={`${image}-${index}`} style={s.photoPreview}>
                        <Image
                          source={{ uri: image }}
                          style={s.photoThumbnail}
                        />
                        <Pressable
                          style={s.removePhoto}
                          onPress={() =>
                            setListingImages((current) =>
                              current.filter((_, itemIndex) => itemIndex !== index),
                            )
                          }
                        >
                          <Text style={s.removePhotoText}>×</Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}
                <Text style={s.fieldLabel}>
                  Videos ({listingVideos.length}/{MAX_LISTING_VIDEOS})
                </Text>
                <Text style={s.verificationText}>
                  Add up to 3 walkthrough videos, 60 seconds and 100 MB each.
                </Text>
                <Pressable
                  disabled={
                    uploadingVideos ||
                    listingVideos.length >= MAX_LISTING_VIDEOS
                  }
                  style={[
                    s.secondaryButton,
                    (uploadingVideos ||
                      listingVideos.length >= MAX_LISTING_VIDEOS) &&
                      s.disabledButton,
                  ]}
                  onPress={pickListingVideos}
                >
                  <Text style={s.secondaryText}>
                    {uploadingVideos
                      ? "Uploading videos…"
                      : listingVideos.length
                        ? "Add more videos"
                        : "Choose videos"}
                  </Text>
                </Pressable>
                {!!listingVideos.length && (
                  <View style={s.photoList}>
                    {listingVideos.map((video, index) => (
                      <View key={`${video}-${index}`} style={s.photoPreview}>
                        <View
                          style={[s.photoThumbnail, s.videoThumbnail]}
                          accessibilityLabel={`Video ${index + 1}`}
                        >
                          <Text style={s.videoThumbnailText}>
                            VIDEO {index + 1}
                          </Text>
                        </View>
                        <Pressable
                          style={s.removePhoto}
                          accessibilityLabel={`Remove video ${index + 1}`}
                          onPress={() =>
                            setListingVideos((current) =>
                              current.filter(
                                (_, itemIndex) => itemIndex !== index,
                              ),
                            )
                          }
                        >
                          <Text style={s.removePhotoText}>×</Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}
                <Text style={s.fieldLabel}>Phone verified</Text>
                <Text style={s.verificationText}>{user?.phone}</Text>
                <Text style={s.fieldLabel}>You are listing as</Text>
                <View style={s.roleRow}>
                  <Pressable
                    style={[
                      s.roleChip,
                      listingRole === "OWNER" && s.roleChipActive,
                    ]}
                    onPress={() => setListingRole("OWNER")}
                  >
                    <Text
                      style={[
                        s.roleChipText,
                        listingRole === "OWNER" && s.roleChipTextActive,
                      ]}
                    >
                      Owner / landlord
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      s.roleChip,
                      listingRole === "BROKER" && s.roleChipActive,
                    ]}
                    onPress={() => setListingRole("BROKER")}
                  >
                    <Text
                      style={[
                        s.roleChipText,
                        listingRole === "BROKER" && s.roleChipTextActive,
                      ]}
                    >
                      Broker
                    </Text>
                  </Pressable>
                </View>
                <View style={s.verificationCard}>
                  <Text style={s.verificationText}>
                    {listingRole === "BROKER" && !user?.brokerVerifiedAt
                      ? "Broker credentials must be reviewed before you can submit listings. Choose Owner / landlord if you own or manage this home."
                      : "Phone verification is complete. New listings stay hidden until an admin reviews the advertiser and approves the listing."}
                  </Text>
                </View>
              </>
            )}
            <Pressable
              disabled={
                busy ||
                uploadingImages ||
                uploadingVideos ||
                (listingStep > 1 &&
                  listingRole === "BROKER" &&
                  !user?.brokerVerifiedAt)
              }
              style={[
                s.searchButton,
                (busy ||
                  uploadingImages ||
                  uploadingVideos ||
                  (listingStep > 1 &&
                    listingRole === "BROKER" &&
                    !user?.brokerVerifiedAt)) &&
                  s.disabledButton,
              ]}
              onPress={() =>
                listingStep === 1
                  ? listingDraft.title.trim().length >= 5 &&
                    listingDraft.city.trim().length >= 2 &&
                    listingDraft.locality.trim().length >= 2 &&
                    Number(listingDraft.price.replace(/[^\d.]/g, "")) > 0 &&
                    Number.isInteger(Number(listingDraft.areaSqft)) &&
                    Number(listingDraft.areaSqft) > 0 &&
                    Number.isInteger(Number(listingDraft.bedrooms)) &&
                    Number.isInteger(Number(listingDraft.bathrooms))
                    ? setListingStep(2)
                    : notify(
                        "Enter a valid title, city, locality, price, area, bedrooms, and bathrooms to continue.",
                      )
                  : saveListing()
              }
            >
              <Text style={s.searchButtonText}>
                {uploadingVideos
                  ? "Uploading videos…"
                  : uploadingImages
                    ? "Uploading photos…"
                    : busy
                      ? "Saving…"
                  : listingStep === 1
                    ? "Continue to media →"
                    : listingEditId
                      ? "Save changes"
                      : "Submit for review"}
              </Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={authOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeAuth}
      >
        <SafeAreaView style={s.modalPage}>
          <ScrollView contentContainerStyle={s.modalContent}>
            <View style={s.modalTop}>
              <Text style={s.sectionEyebrow}>SECURE SIGN IN</Text>
              <Pressable onPress={closeAuth}>
                <Text style={s.close}>×</Text>
              </Pressable>
            </View>
            <Text style={s.detailTitle}>
              {authStep === "phone"
                ? "Start with your phone"
                : authStep === "code"
                  ? "Verify your number"
                  : authStep === "email"
                    ? "Verify your email"
                    : "Complete your account"}
            </Text>
            <Text style={s.profileCopy}>
              {authStep === "phone"
                ? "We’ll check your number after verification and guide you through sign in or sign up."
                : authStep === "code"
                  ? `Enter the one-time code sent to ${phone}. We’ll find your account after verification.`
                  : authStep === "email"
                    ? "Email verification is required to finish sign-in and unlock Homekind features."
                    : "Your phone is verified. Add your details and a verified email to create your account."}
            </Text>
            {authStep === "phone" ? (
              <>
                <Text style={s.fieldLabel}>
                  Phone number in international format
                </Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+919876543210"
                  keyboardType="phone-pad"
                  style={s.formInput}
                />
                <Pressable
                  disabled={busy}
                  style={s.searchButton}
                  onPress={sendCode}
                >
                  <Text style={s.searchButtonText}>
                    {busy ? "Sending…" : "Send verification code"}
                  </Text>
                </Pressable>
              </>
            ) : authStep === "code" ? (
              <>
                <Text style={s.fieldLabel}>Six-digit code</Text>
                <Text style={s.verificationText}>
                  Enter the code sent to your phone. Development mode prints it in the API terminal.
                </Text>
                <TextInput
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="000000"
                  keyboardType="number-pad"
                  maxLength={6}
                  style={s.formInput}
                />
                <Pressable
                  disabled={busy}
                  style={s.searchButton}
                  onPress={completeSignIn}
                >
                  <Text style={s.searchButtonText}>
                    {busy ? "Checking…" : "Verify number"}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setOtp("");
                    setAuthStep("phone");
                  }}
                  style={s.authBackButton}
                >
                  <Text style={s.manageAction}>Change phone number</Text>
                </Pressable>
              </>
            ) : authStep === "signup" ? (
              <>
                <Text style={s.fieldLabel}>Your name</Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Full name"
                  autoCapitalize="words"
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>Email address (required)</Text>
                <TextInput
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    setEmailCodeSent(false);
                  }}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={s.formInput}
                />
                <Text style={s.fieldLabel}>I am a</Text>
                <View style={s.roleRow}>
                  {(["CUSTOMER", "OWNER", "BROKER"] as const).map((value) => (
                    <Pressable
                      key={value}
                      style={[s.roleChip, role === value && s.roleChipActive]}
                      onPress={() => setRole(value)}
                    >
                      <Text
                        style={[
                          s.roleChipText,
                          role === value && s.roleChipTextActive,
                        ]}
                      >
                        {value === "CUSTOMER"
                          ? "Customer"
                          : value === "OWNER"
                            ? "Owner"
                            : "Broker"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {role === "BROKER" && (
                  <>
                    <Text style={s.fieldLabel}>Brokerage company name</Text>
                    <TextInput
                      value={companyName}
                      onChangeText={setCompanyName}
                      placeholder="Company name"
                      autoCapitalize="words"
                      style={s.formInput}
                    />
                  </>
                )}
                <Pressable
                  disabled={
                    busy ||
                    !fullName.trim() ||
                    !email.trim() ||
                    (role === "BROKER" && !companyName.trim())
                  }
                  style={[
                    s.searchButton,
                    (busy ||
                      !fullName.trim() ||
                      !email.trim() ||
                      (role === "BROKER" && !companyName.trim())) &&
                      s.disabledButton,
                  ]}
                  onPress={completeSignup}
                >
                  <Text style={s.searchButtonText}>
                    {busy ? "Creating account…" : "Create account"}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setSignupToken(null);
                    setOtp("");
                    setAuthStep("phone");
                  }}
                  style={s.authBackButton}
                >
                  <Text style={s.manageAction}>Use a different phone number</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={s.fieldLabel}>Email address</Text>
                <TextInput
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    setEmailCodeSent(false);
                  }}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={s.formInput}
                />
                <Pressable
                  disabled={busy || !email.trim()}
                  style={[
                    s.secondaryButton,
                    (busy || !email.trim()) && s.disabledButton,
                  ]}
                  onPress={sendEmailCode}
                >
                  <Text style={s.secondaryText}>
                    {busy
                      ? "Sending…"
                      : emailCodeSent
                        ? "Send or resend verification code"
                        : "Send verification code"}
                  </Text>
                </Pressable>
                {emailCodeSent && (
                  <>
                    <Text style={s.fieldLabel}>Six-digit email code</Text>
                    <TextInput
                      value={emailOtp}
                      onChangeText={setEmailOtp}
                      placeholder="000000"
                      keyboardType="number-pad"
                      maxLength={6}
                      style={s.formInput}
                    />
                    <Pressable
                      disabled={busy || emailOtp.length !== 6}
                      style={[
                        s.searchButton,
                        (busy || emailOtp.length !== 6) && s.disabledButton,
                      ]}
                      onPress={verifyEmail}
                    >
                      <Text style={s.searchButtonText}>
                        {busy ? "Verifying…" : "Verify email and continue"}
                      </Text>
                    </Pressable>
                  </>
                )}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.paper },
  scroll: { paddingBottom: 20 },
  header: {
    height: 58,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  brandMark: {
    height: 27,
    width: 27,
    borderRadius: 15,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: { color: C.white, fontSize: 18, fontWeight: "800" },
  brandText: {
    color: C.green,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.7,
  },
  city: { flexDirection: "row", alignItems: "center", gap: 5, marginRight: 15 },
  pin: { fontSize: 21, color: C.coral },
  cityLabel: { fontSize: 8, color: C.muted, letterSpacing: 1 },
  cityName: { fontSize: 11, color: C.ink, fontWeight: "700", marginTop: 2 },
  avatar: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: "#E7D5C8",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#704C3A", fontWeight: "700" },
  hero: {
    paddingHorizontal: 20,
    paddingTop: 29,
    paddingBottom: 22,
    backgroundColor: "#F0F3EC",
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: C.green,
  },
  heroTitle: {
    fontSize: 45,
    lineHeight: 49,
    fontWeight: "600",
    letterSpacing: -2.2,
    color: "#21342E",
    marginTop: 17,
  },
  coral: { color: C.coral },
  heroCopy: {
    fontSize: 12,
    color: C.muted,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 18,
  },
  searchCard: {
    padding: 9,
    backgroundColor: C.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#EFF0E9",
  },
  segmentRow: {
    height: 39,
    backgroundColor: "#F1F3EF",
    borderRadius: 7,
    padding: 3,
    flexDirection: "row",
    gap: 4,
  },
  segment: {
    flex: 1,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentActive: { backgroundColor: C.white },
  segmentText: { fontSize: 11, fontWeight: "600", color: C.muted },
  segmentTextActive: { color: C.green },
  searchInputRow: {
    height: 45,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F1EC",
  },
  searchIcon: { fontSize: 24, color: C.muted },
  searchInput: { flex: 1, fontSize: 12, color: C.ink },
  searchActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
    alignItems: "stretch",
  },
  filterButton: {
    height: 40,
    flex: 1,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  filterText: { fontSize: 11, fontWeight: "600", color: "#59645E" },
  searchButton: {
    height: 43,
    flex: 1,
    backgroundColor: C.green,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  searchActionButton: { height: 40, marginTop: 0 },
  searchButtonText: { color: C.white, fontSize: 12, fontWeight: "700" },
  trustLine: { fontSize: 9, color: "#78847C", marginTop: 12 },
  section: { paddingHorizontal: 20, paddingTop: 25 },
  sectionHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  sectionEyebrow: {
    fontSize: 8,
    fontWeight: "700",
    color: "#909890",
    letterSpacing: 0.8,
  },
  sectionTitle: {
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.5,
    color: C.ink,
    marginTop: 6,
  },
  viewAll: {
    fontSize: 10,
    fontWeight: "700",
    color: C.green,
    paddingBottom: 3,
  },
  chips: { gap: 7, paddingVertical: 15 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  chipActive: { backgroundColor: C.mint, borderColor: C.mint },
  chipText: { fontSize: 9, color: "#667069" },
  chipTextActive: { color: C.green, fontWeight: "700" },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 11,
  },
  card: {
    width: "48.5%",
    borderRadius: 9,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: "#ECEEE8",
    overflow: "hidden",
  },
  cardImage: { width: "100%", height: 126, backgroundColor: "#E9ECE8" },
  imagePlaceholder: { alignItems: "center", justifyContent: "center" },
  imagePlaceholderText: { fontSize: 12, color: "#829187", fontWeight: "700" },
  verified: {
    position: "absolute",
    left: 6,
    top: 7,
    backgroundColor: "#FFFFFFEE",
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 4,
  },
  verifiedText: { fontSize: 7, fontWeight: "700", color: "#315B4B" },
  saveButton: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 27,
    height: 27,
    borderRadius: 15,
    backgroundColor: "#FFFFFFEE",
    alignItems: "center",
    justifyContent: "center",
  },
  heart: { fontSize: 17, color: "#5D6860", lineHeight: 21 },
  heartSaved: { color: "#CB725C" },
  cardBody: { padding: 9 },
  cardMeta: { flexDirection: "row", justifyContent: "space-between", gap: 2 },
  kindLabel: { fontSize: 7, color: "#89918A" },
  fresh: { fontSize: 7, color: "#66816E" },
  cardTitle: {
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 15,
    color: C.ink,
    marginTop: 7,
    minHeight: 30,
  },
  locality: { fontSize: 8, color: C.muted, marginTop: 2 },
  cardBottom: {
    borderTopWidth: 1,
    borderTopColor: "#F0F1ED",
    marginTop: 9,
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 2,
  },
  price: { fontSize: 10, fontWeight: "800", color: C.green, flexShrink: 1 },
  facts: { fontSize: 7, color: C.muted },
  empty: { alignItems: "center", paddingVertical: 34 },
  emptyIcon: { fontSize: 33, color: "#93A399" },
  emptyTitle: { fontSize: 14, fontWeight: "700", color: C.ink, marginTop: 9 },
  emptyCopy: {
    fontSize: 11,
    color: C.muted,
    marginTop: 5,
    textAlign: "center",
  },
  promise: {
    marginHorizontal: 20,
    marginTop: 25,
    marginBottom: 15,
    padding: 14,
    borderRadius: 9,
    backgroundColor: "#EAF0E9",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  promiseIcon: { fontSize: 21, color: "#55806A" },
  promiseCopy: { flex: 1 },
  promiseTitle: { fontSize: 12, fontWeight: "700", color: C.ink },
  promiseText: { fontSize: 9, color: C.muted, marginTop: 3 },
  arrow: { fontSize: 19, color: C.green },
  tabBar: {
    height: 62,
    paddingHorizontal: 9,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  tabItem: {
    minWidth: 53,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabIcon: { fontSize: 20, color: "#89918A", height: 23 },
  tabSelected: { color: C.green },
  tabLabel: { fontSize: 8, color: "#89918A" },
  tabLabelSelected: { color: C.green, fontWeight: "700" },
  profileScreen: { padding: 23, paddingTop: 32 },
  profileCopy: {
    fontSize: 12,
    color: C.muted,
    lineHeight: 19,
    marginVertical: 12,
  },
  verificationCard: {
    padding: 13,
    backgroundColor: "#F2F6F1",
    borderRadius: 8,
    marginVertical: 12,
  },
  subscriptionCard: {
    padding: 14,
    backgroundColor: C.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.line,
    marginVertical: 12,
  },
  subscriptionPlanButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    marginTop: 8,
    borderRadius: 9,
    backgroundColor: "#F5F7F2",
  },
  subscriptionRefresh: { alignSelf: "flex-start", paddingVertical: 10 },
  verificationTitle: { fontSize: 11, fontWeight: "700", color: C.green },
  verificationText: {
    fontSize: 11,
    color: "#5E7565",
    lineHeight: 16,
    marginTop: 4,
  },
  roleRow: { flexDirection: "row", gap: 7, marginVertical: 9 },
  roleChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  roleChipActive: { backgroundColor: C.mint, borderColor: C.mint },
  roleChipText: { fontSize: 10, color: C.muted, fontWeight: "600" },
  roleChipTextActive: { color: C.green },
  authBackButton: { alignSelf: "center", paddingVertical: 12 },
  numericRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  numericField: { flex: 1 },
  numericLabel: { fontSize: 9, color: C.muted, marginBottom: 5 },
  amenityList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 8,
  },
  amenityTag: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: C.white,
  },
  amenityTagActive: { borderColor: C.green, backgroundColor: C.mint },
  amenityText: { fontSize: 10, color: C.muted },
  amenityTextActive: { color: C.green, fontWeight: "700" },
  detailScrollContent: { padding: 18, paddingTop: 10, paddingBottom: 24 },
  detailTopBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  detailBrand: { gap: 3 },
  detailEyebrow: {
    color: C.green,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  detailUpdated: { color: C.muted, fontSize: 9 },
  detailCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  detailHero: {
    height: 230,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#E9ECE8",
    position: "relative",
  },
  detailGallery: { width: "100%", height: 230 },
  detailHeroImage: { height: 230, marginTop: 0, borderRadius: 0 },
  detailHeroTop: {
    position: "absolute",
    top: 11,
    left: 11,
    right: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  detailTrustBadge: {
    minHeight: 30,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFFEE",
  },
  detailTrustText: { color: C.green, fontSize: 9, fontWeight: "700" },
  detailMediaCounter: {
    position: "absolute",
    bottom: 11,
    right: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: "rgba(32,43,40,0.76)",
  },
  detailMediaCounterText: { color: C.white, fontSize: 10, fontWeight: "700" },
  detailIntro: { marginTop: 18 },
  detailTagRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  detailKindBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: C.mint,
  },
  detailKindText: {
    color: C.green,
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  detailPropertyTypeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
  },
  detailPropertyTypeText: {
    color: C.muted,
    fontSize: 8,
    fontWeight: "700",
  },
  detailLocationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  detailLocationText: { color: C.muted, fontSize: 11 },
  detailPriceCard: {
    marginTop: 16,
    padding: 15,
    borderRadius: 13,
    backgroundColor: "#EEF4EF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  detailPriceCopy: { flex: 1 },
  detailPriceLabel: {
    color: C.muted,
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 1,
  },
  detailPriceIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },
  detailSection: { marginTop: 23 },
  detailSectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 11,
  },
  detailSectionTitle: { color: C.ink, fontSize: 14, fontWeight: "800" },
  detailSectionHint: { color: C.muted, fontSize: 9, marginTop: 3 },
  detailMetricGrid: { flexDirection: "row", gap: 7 },
  detailMetricCard: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 11,
    backgroundColor: C.white,
  },
  detailMetricIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.mint,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  detailMetricValue: {
    color: C.ink,
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  detailMetricLabel: {
    color: C.muted,
    fontSize: 7,
    marginTop: 3,
    textAlign: "center",
  },
  detailFactGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  detailFactCard: {
    width: "48%",
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 10,
    backgroundColor: C.white,
  },
  detailFactCopy: { flex: 1 },
  detailFactLabel: { color: C.muted, fontSize: 8 },
  detailFactValue: {
    color: C.ink,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 3,
  },
  detailDealCard: {
    marginTop: 22,
    padding: 13,
    borderRadius: 13,
    backgroundColor: "#F5F7F2",
  },
  detailDealIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: C.mint,
  },
  detailDealHeadingCopy: { flex: 1, marginLeft: 9 },
  detailAmenityGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  detailAmenityCard: {
    width: "31%",
    minHeight: 66,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#F5F7F2",
  },
  detailAmenityIcon: {
    width: 29,
    height: 29,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: C.white,
    marginBottom: 5,
  },
  detailAmenityText: {
    color: C.ink,
    fontSize: 8,
    textAlign: "center",
  },
  detailAboutCard: {
    marginTop: 23,
    padding: 14,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  detailUnlockCard: {
    marginTop: 23,
    padding: 14,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: "#F5F7F2",
  },
  detailPlanList: { marginTop: 10 },
  detailPlanButton: {
    minHeight: 45,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    marginTop: 8,
    borderRadius: 9,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  detailPlanTitle: { color: C.ink, fontSize: 11, fontWeight: "700" },
  detailPlanAction: { color: C.green, fontSize: 10, fontWeight: "800" },
  detailContactCard: {
    marginTop: 15,
    padding: 14,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  detailContactActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  detailContactAction: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: 9,
    backgroundColor: C.mint,
  },
  detailContactText: { color: C.green, fontSize: 10, fontWeight: "700" },
  detailAboutIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: C.mint,
  },
  detailDescription: {
    color: "#5E7565",
    fontSize: 11,
    lineHeight: 18,
    marginTop: 11,
  },
  detailReadMore: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 10,
  },
  detailReadMoreText: { color: C.green, fontSize: 10, fontWeight: "700" },
  detailActionBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: C.line,
    backgroundColor: C.white,
  },
  detailSaveAction: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: C.line,
  },
  detailAskAction: {
    height: 42,
    minWidth: 66,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: C.line,
  },
  detailAskText: { color: C.green, fontSize: 10, fontWeight: "700" },
  detailPrimaryAction: {
    height: 42,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: C.green,
  },
  detailPrimaryActionText: {
    color: C.white,
    fontSize: 10,
    fontWeight: "700",
  },
  galleryLink: { alignSelf: "center", padding: 10 },
  galleryHeader: { marginHorizontal: 20, marginTop: 12 },
  galleryGrid: { padding: 20, paddingTop: 12 },
  galleryItem: { marginBottom: 16 },
  galleryImage: {
    width: "100%",
    height: 240,
    borderRadius: 9,
    backgroundColor: "#E9ECE8",
  },
  galleryImageLabel: { color: C.muted, fontSize: 10, marginTop: 5 },
  myListingHeading: { marginTop: 21, marginBottom: 10 },
  manageCard: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
    marginBottom: 9,
  },
  manageTitle: { fontSize: 12, fontWeight: "700", color: C.ink },
  manageMeta: { fontSize: 10, color: C.muted, marginTop: 4 },
  manageActions: { flexDirection: "row", gap: 18, marginTop: 10 },
  manageAction: { fontSize: 11, fontWeight: "700", color: C.green },
  deleteAction: { color: C.coral },
  modalPage: { flex: 1, backgroundColor: C.white },
  modalContent: { padding: 20, paddingBottom: 38 },
  modalTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  close: { fontSize: 28, color: C.muted, lineHeight: 30 },
  detailImage: {
    width: "100%",
    height: 230,
    borderRadius: 10,
    marginTop: 12,
    backgroundColor: "#E9ECE8",
  },
  descriptionInput: { height: 100, paddingTop: 12 },
  photoList: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  photoPreview: { position: "relative" },
  photoThumbnail: {
    width: 78,
    height: 78,
    borderRadius: 7,
    backgroundColor: "#E9ECE8",
  },
  videoThumbnail: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.mint,
  },
  videoThumbnailText: {
    color: C.green,
    fontSize: 10,
    fontWeight: "700",
  },
  removePhoto: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  removePhotoText: { color: C.ink, fontSize: 16, lineHeight: 18 },
  detailTitle: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.7,
    color: C.ink,
    marginTop: 10,
  },
  detailPrice: {
    fontSize: 22,
    fontWeight: "800",
    color: C.green,
    marginTop: 4,
  },
  secondaryButton: {
    height: 43,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 9,
  },
  secondaryText: { fontSize: 12, color: C.green, fontWeight: "700" },
  stepTrack: { flexDirection: "row", gap: 5, marginVertical: 18 },
  stepDot: { height: 4, flex: 1, borderRadius: 3, backgroundColor: C.line },
  stepDone: { height: 4, flex: 1, borderRadius: 3, backgroundColor: "#7C9B85" },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#57635B",
    marginTop: 14,
    marginBottom: 6,
  },
  formInput: {
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 7,
    fontSize: 12,
    color: C.ink,
  },
  disabledButton: { opacity: 0.45 },
});
