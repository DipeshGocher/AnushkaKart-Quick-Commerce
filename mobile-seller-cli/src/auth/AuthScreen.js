import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import { useRouter } from "../navigation/router";
import { Mail, Lock, User, Phone, Store, MapPin, FileText, ArrowRight } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import { useAuth } from "./AuthContext";
import AuthShell from "./AuthShell";
import ForgotPasswordFlow from "./ForgotPasswordFlow";
import DocBox from "../components/DocBox";
import ShopLocationPicker from "../components/ShopLocationPicker";
import { Button, Chip, FieldError, FieldOk, Label, SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { toast } from "../utils/toast";
import {
  BUSINESS_PROOF_TYPES,
  documentsOfStep,
  emptyDocuments,
  firstError,
  normalizeGst,
  validateDocumentFile,
  validateSignupStep,
} from "../utils/signupValidation";
import { fileField } from "../utils/pickImages";

// Live input checks (same rules as the web Auth.jsx)
const isValidEmail = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((val || "").trim());
const isValidPhone = (val) => /^[6-9]\d{9}$/.test((val || "").trim()) || /^\d{10}$/.test((val || "").trim());
const isValidLoginIdentifier = (val) => isValidEmail(val) || isValidPhone(val);
const isValidPassword = (val) => (val || "").trim().length >= 6;
const isValidName = (val) => (val || "").trim().length >= 2;
const isValidShopName = (val) => (val || "").trim().length >= 3;
const isValidPincode = (val) => /^\d{6}$/.test((val || "").trim());

const INITIAL_FORM_DATA = {
  email: "",
  password: "",
  name: "",
  shopName: "",
  phone: "",
  locality: "",
  pincode: "",
  city: "",
  state: "",
  category: "",
  description: "",
  lat: null,
  lng: null,
  radius: 5,
  address: "",
  gstNumber: "",
  businessProofType: "",
  sellingHeaders: [],
};

// the map answers "Custom Location" when it could not read the address: that is not an address
const usableAddress = (a) => (a && String(a).trim() && !/^custom location$/i.test(String(a).trim()) ? String(a).trim() : "");

export default function AuthScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [signupStep, setSignupStep] = useState(1);
  const [forgot, setForgot] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [documents, setDocuments] = useState(emptyDocuments());
  const [exists, setExists] = useState({ email: false, phone: false });
  const [mapOpen, setMapOpen] = useState(false);
  const [sellOptions, setSellOptions] = useState({ status: "loading", list: [] });
  const busy = useRef(false);

  const loadSellOptions = async () => {
    setSellOptions({ status: "loading", list: [] });
    try {
      const res = await sellerApi.signupCategories();
      setSellOptions({ status: "ok", list: res.data?.result?.categories || [] });
    } catch {
      setSellOptions({ status: "error", list: [] });
    }
  };
  useEffect(() => {
    if (!isLogin && sellOptions.status === "loading" && sellOptions.list.length === 0) loadSellOptions();
  }, [isLogin]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearError = (name) => setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  const markTouched = (name) => setTouched((prev) => ({ ...prev, [name]: true }));

  const set = (name, raw) => {
    markTouched(name);
    clearError(name);
    let value = raw;
    if (name === "gstNumber") value = normalizeGst(raw).slice(0, 15);
    else if (name === "name") value = raw.replace(/[^a-zA-Z\s]/g, "");
    else if (name === "email") {
      value = isLogin ? raw.trim() : raw.replace(/\s+/g, "").toLowerCase();
      setExists((e) => ({ ...e, email: false }));
    } else if (name === "phone") {
      value = raw.replace(/[^0-9]/g, "").slice(0, 10);
      setExists((e) => ({ ...e, phone: false }));
    } else if (name === "city" || name === "state") value = raw.replace(/[^a-zA-Z\s]/g, "");
    else if (name === "pincode") value = raw.replace(/[^0-9]/g, "").slice(0, 6);
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // Signup: tell the seller early when this email / number is already registered.
  const handleBlur = async (name) => {
    markTouched(name);
    if (isLogin) return;
    const value = formData[name];
    if ((name === "email" && isValidEmail(value)) || (name === "phone" && /^\d{10}$/.test(value))) {
      try {
        const res = await sellerApi.checkExists({ [name]: value });
        const found = !!res.data?.result?.exists;
        setExists((e) => ({ ...e, [name]: found }));
        if (found) toast.error(`A seller with this ${name} already exists.`);
      } catch {
        // ignore errors on blur
      }
    }
  };

  const toggleSelling = (id) => {
    clearError("sellingHeaders");
    setFormData((prev) => {
      const now = Array.isArray(prev.sellingHeaders) ? prev.sellingHeaders : [];
      return { ...prev, sellingHeaders: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] };
    });
  };

  const handleLocationSelect = (location) => {
    clearError("location");
    ["locality", "pincode", "city", "state", "address"].forEach(clearError);
    setFormData((prev) => ({
      ...prev,
      lat: location.lat,
      lng: location.lng,
      radius: location.radius,
      address: usableAddress(location.address) || prev.address,
      locality: location.locality || prev.locality,
      pincode: location.pincode || prev.pincode,
      city: location.city || prev.city,
      state: location.state || prev.state,
    }));
  };

  const handleDocument = (docName, file) => {
    const problem = validateDocumentFile(docName, file);
    if (problem) {
      setErrors((prev) => ({ ...prev, [docName]: problem }));
      setDocuments((prev) => ({ ...prev, [docName]: null }));
      toast.error(problem);
      return;
    }
    clearError(docName);
    setDocuments((prev) => ({ ...prev, [docName]: file }));
  };

  const submit = async () => {
    if (busy.current) return;
    try {
      if (isLogin) {
        markTouched("email");
        markTouched("password");
        if (!isValidLoginIdentifier(formData.email)) {
          toast.error("Please enter a valid email address or 10-digit mobile number.");
          return;
        }
        if (!isValidPassword(formData.password)) {
          toast.error("Password must be at least 6 characters.");
          return;
        }
      } else {
        const stepErrors = validateSignupStep(signupStep, formData, documents);
        if (Object.keys(stepErrors).length > 0) {
          setErrors(stepErrors);
          toast.error(firstError(stepErrors));
          return;
        }
        setErrors({});
        if (!isValidEmail(formData.email || "")) return toast.error("Please enter a valid business email address.");
        if (!isValidPhone(formData.phone || "")) return toast.error("Please enter a valid 10-digit contact number.");
        if (exists.email) return toast.error("A seller with this email already exists.");
        if (exists.phone) return toast.error("A seller with this phone already exists.");
      }
      if ((formData.password || "").trim().length < 6) return toast.error("Password must be at least 6 characters.");

      if (!isLogin && signupStep < 3) {
        setSignupStep((p) => p + 1);
        return;
      }

      busy.current = true;
      setIsLoading(true);
      // The backend expects one address string
      const address = formData.address || [formData.locality, formData.city, formData.state, formData.pincode].filter(Boolean).join(", ");

      if (isLogin) {
        const response = await sellerApi.login({ emailOrPhone: formData.email, password: formData.password });
        const { token, seller } = response.data.result;
        await login({ token, seller });
        toast.success("Welcome back, Partner!");
        router.replace("/");
      } else {
        const payload = new FormData();
        Object.entries({ ...formData, address }).forEach(([key, value]) => {
          if (key === "sellingHeaders") payload.append(key, JSON.stringify(Array.isArray(value) ? value : []));
          else if (value !== null && value !== undefined && value !== "") payload.append(key, String(value));
        });
        Object.entries(documents).forEach(([key, file]) => {
          if (file) payload.append(key, fileField(file));
        });
        await sellerApi.signup(payload);
        setIsLogin(true);
        setSignupStep(1);
        setDocuments(emptyDocuments());
        setErrors({});
        setFormData((prev) => ({ ...prev, password: "" }));
        toast.success("Application submitted. Login is enabled only after admin approval.");
        router.replace({ pathname: "/pending-approval", params: { applicationStatus: "pending" } });
      }
    } catch (error) {
      if (isLogin && error.response?.status === 403) {
        const result = error.response?.data?.result || {};
        router.replace({
          pathname: "/pending-approval",
          params: { applicationStatus: result.applicationStatus || "pending", rejectionReason: result.rejectionReason || "" },
        });
      }
      toast.error(apiErrorMessage(error, "Authentication failed"));
    } finally {
      busy.current = false;
      setIsLoading(false);
    }
  };

  const switchMode = () => {
    const next = !isLogin;
    setIsLogin(next);
    setSignupStep(1);
    setErrors({});
    setTouched({});
    setExists({ email: false, phone: false });
    setFormData(next ? INITIAL_FORM_DATA : (prev) => ({ ...prev, password: "" }));
  };

  const state = (name, valid) => (errors[name] ? "bad" : !touched[name] || !formData[name] ? undefined : valid ? "ok" : "bad");

  const title = isLogin ? (forgot ? "Forgot Password" : "Welcome Back") : `Seller Signup (${signupStep}/3)`;
  const subtitle = isLogin
    ? forgot
      ? "Verify your mobile number with an OTP, then set a new password."
      : "Access your unified Seller Dashboard and manage orders."
    : signupStep === 1
      ? "Register your store and Start Operating instantly."
      : signupStep === 2
        ? "Add your shop photo, pin the shop on the map and check the address."
        : "Upload verification documents to complete your application.";

  const renderDoc = (doc) => (
    <View key={doc.id} style={{ gap: 10 }}>
      {doc.id === "businessProof" ? (
        <SelectField
          label="Business proof type"
          placeholder="Select business proof type *"
          value={formData.businessProofType}
          options={BUSINESS_PROOF_TYPES}
          error={errors.businessProofType}
          onChange={(v) => {
            clearError("businessProofType");
            setFormData((p) => ({ ...p, businessProofType: v }));
          }}
        />
      ) : null}
      <DocBox
        label={doc.label}
        required={doc.required}
        hint={doc.hint}
        imageOnly={doc.imageOnly}
        file={documents[doc.id]}
        error={errors[doc.id]}
        onPick={(f) => handleDocument(doc.id, f)}
      />
    </View>
  );

  return (
    <AuthShell
      title={title}
      subtitle={subtitle}
      footer={
        forgot ? null : (
          <>
            <Text style={s.switch}>
              {isLogin ? "New to the platform? " : "Already part of us? "}
              <Text style={s.switchLink} onPress={switchMode}>
                {isLogin ? "Register Store" : "Sign In"}
              </Text>
            </Text>
            <View style={s.legal}>
              <Text style={s.legalLink} onPress={() => router.push("/terms")}>Seller Terms</Text>
              <Text style={s.legalDot}>•</Text>
              <Text style={s.legalLink} onPress={() => router.push("/privacy")}>Seller Privacy Policy</Text>
            </View>
          </>
        )
      }
    >
      {forgot ? (
        <ForgotPasswordFlow
          onBack={() => setForgot(false)}
          onDone={(phone) => {
            setForgot(false);
            setFormData((prev) => ({ ...prev, email: phone, password: "" }));
          }}
        />
      ) : (
        <View style={{ gap: 14 }}>
          {(isLogin || signupStep === 1) && (
            <>
              {!isLogin && (
                <>
                  <View>
                    <TextField icon={User} placeholder="Owner Name" maxLength={50} value={formData.name} onChangeText={(v) => set("name", v)} onBlur={() => handleBlur("name")} state={state("name", isValidName(formData.name))} error={errors.name} />
                    {touched.name && formData.name && !errors.name ? (
                      isValidName(formData.name) ? <FieldOk message="Valid Owner Name" /> : <FieldError message="Min 2 letters required" />
                    ) : null}
                  </View>
                  <View>
                    <TextField icon={Store} placeholder="Shop / Business Name" value={formData.shopName} onChangeText={(v) => set("shopName", v)} onBlur={() => handleBlur("shopName")} state={state("shopName", isValidShopName(formData.shopName))} error={errors.shopName} />
                    {touched.shopName && formData.shopName && !errors.shopName ? (
                      isValidShopName(formData.shopName) ? <FieldOk message="Valid Business Name" /> : <FieldError message="Min 3 characters required" />
                    ) : null}
                  </View>
                </>
              )}

              <View>
                <TextField
                  icon={Mail}
                  placeholder={isLogin ? "Email or Phone Number" : "Business Email"}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  value={formData.email}
                  onChangeText={(v) => set("email", v)}
                  onBlur={() => handleBlur("email")}
                  state={state("email", isLogin ? isValidLoginIdentifier(formData.email) : isValidEmail(formData.email))}
                  error={!isLogin ? errors.email : undefined}
                />
                {touched.email && formData.email && !errors.email ? (
                  isLogin ? (
                    isValidEmail(formData.email) ? <FieldOk message="Standard Email format detected" /> : isValidPhone(formData.email) ? <FieldOk message="Standard 10-digit Mobile number detected" /> : <FieldError message="Enter a valid email (e.g. name@domain.com) or 10-digit mobile number" />
                  ) : isValidEmail(formData.email) ? <FieldOk message="Standard Business Email format" /> : <FieldError message="Please enter a valid business email address" />
                ) : null}
              </View>

              {!isLogin && (
                <View>
                  <TextField icon={Phone} placeholder="Contact Number" keyboardType="phone-pad" value={formData.phone} onChangeText={(v) => set("phone", v)} onBlur={() => handleBlur("phone")} state={state("phone", isValidPhone(formData.phone))} error={errors.phone} />
                  {touched.phone && formData.phone && !errors.phone ? (
                    isValidPhone(formData.phone) ? <FieldOk message="Standard 10-digit Mobile number" /> : <FieldError message={`Enter a valid 10-digit mobile number (${formData.phone.length}/10)`} />
                  ) : null}
                </View>
              )}

              <View>
                <TextField icon={Lock} secure placeholder="Enter your password" autoCapitalize="none" autoComplete="current-password" value={formData.password} onChangeText={(v) => set("password", v)} onBlur={() => handleBlur("password")} state={state("password", isValidPassword(formData.password))} error={!isLogin ? errors.password : undefined} />
                {touched.password && formData.password && !errors.password ? (
                  isValidPassword(formData.password) ? <FieldOk message={`Password format valid (${formData.password.length} characters)`} /> : <FieldError message={`Password must be at least 6 characters (${formData.password.length}/6)`} />
                ) : null}
              </View>

              {!isLogin && (
                <View>
                  <Label required>What will you sell?</Label>
                  {sellOptions.status === "loading" && <Text style={s.note}>Loading categories...</Text>}
                  {sellOptions.status === "error" && (
                    <Text style={[s.note, { color: colors.rose500 }]}>
                      Could not load the categories. <Text style={{ textDecorationLine: "underline" }} onPress={loadSellOptions}>Try again</Text>
                    </Text>
                  )}
                  {sellOptions.status === "ok" && sellOptions.list.length === 0 && <Text style={s.note}>No categories are available yet. Please try again later.</Text>}
                  <View style={s.chips}>
                    {sellOptions.list.map((c) => (
                      <Chip key={c.id} label={c.name} on={(formData.sellingHeaders || []).includes(c.id)} bad={!!errors.sellingHeaders} onPress={() => toggleSelling(c.id)} />
                    ))}
                  </View>
                  <FieldError message={errors.sellingHeaders} />
                </View>
              )}

              {isLogin && (
                <Text style={s.forgot} onPress={() => setForgot(true)}>
                  Forgot Password?
                </Text>
              )}
            </>
          )}

          {!isLogin && signupStep === 2 && (
            <>
              <Text style={s.section}>Shop Photo & Location</Text>
              {documentsOfStep(2).map(renderDoc)}
              <View>
                <Pressable
                  onPress={() => setMapOpen(true)}
                  style={[s.pin, errors.location ? s.pinBad : formData.lat ? s.pinOn : s.pinOff]}
                  accessibilityRole="button"
                >
                  <MapPin size={18} color={formData.lat ? colors.brand600 : colors.slate600} />
                  <Text style={[s.pinText, formData.lat && { color: colors.brand700 }]}>
                    {formData.lat ? "Shop location pinned" : "Pin your shop on the map"}
                    {!formData.lat ? <Text style={{ color: colors.rose500 }}> *</Text> : null}
                  </Text>
                </Pressable>
                {formData.lat ? <Text style={s.note}>{`${formData.address || "Location selected"} (${formData.radius}km)`}</Text> : <Text style={s.note}>Mark the exact place of your shop</Text>}
                <FieldError message={errors.location} />
              </View>
              <Text style={s.note}>After you pin the shop, the address boxes below are filled from the map. Please check them and correct them if needed.</Text>
              <TextField icon={MapPin} placeholder="Locality / Area" value={formData.locality} onChangeText={(v) => set("locality", v)} error={errors.locality} />
              <TextField icon={MapPin} placeholder="Pincode" keyboardType="number-pad" value={formData.pincode} onChangeText={(v) => set("pincode", v)} onBlur={() => handleBlur("pincode")} state={state("pincode", isValidPincode(formData.pincode))} error={errors.pincode} />
              {touched.pincode && formData.pincode && !errors.pincode ? (
                isValidPincode(formData.pincode) ? <FieldOk message="Valid 6-digit Pincode" /> : <FieldError message={`Pincode must be 6 digits (${formData.pincode.length}/6)`} />
              ) : null}
              <TextField icon={MapPin} placeholder="City" value={formData.city} onChangeText={(v) => set("city", v)} error={errors.city} />
              <TextField icon={MapPin} placeholder="State" value={formData.state} onChangeText={(v) => set("state", v)} error={errors.state} />
              <TextField icon={MapPin} multiline placeholder="Full address" value={formData.address} onChangeText={(v) => set("address", v)} error={errors.address} />
            </>
          )}

          {!isLogin && signupStep === 3 && (
            <>
              <Text style={s.section}>Verification Details</Text>
              <TextField icon={FileText} autoCapitalize="characters" autoCorrect={false} maxLength={15} placeholder="GST Number * (15 characters)" value={formData.gstNumber} onChangeText={(v) => set("gstNumber", v)} error={errors.gstNumber} />
              <Text style={s.section}>Documents</Text>
              {documentsOfStep(3).map(renderDoc)}
              <Text style={s.agree}>
                By submitting your application, you agree to the{" "}
                <Text style={s.agreeLink} onPress={() => router.push("/terms")}>Seller Terms & Conditions</Text> and{" "}
                <Text style={s.agreeLink} onPress={() => router.push("/privacy")}>Seller Privacy Policy</Text>.
              </Text>
            </>
          )}

          <View style={{ flexDirection: "row", gap: 12, paddingTop: 4 }}>
            {!isLogin && signupStep > 1 ? <Button title="BACK" variant="soft" onPress={() => setSignupStep((p) => Math.max(1, p - 1))} style={{ flex: 1 }} /> : null}
            <Button
              style={{ flex: !isLogin && signupStep > 1 ? 2 : 1 }}
              title={isLoading ? "WORKING..." : isLogin ? "ENTER DASHBOARD" : signupStep < 3 ? "NEXT STEP" : "SUBMIT APPLICATION"}
              onPress={submit}
              loading={isLoading}
              icon={ArrowRight}
            />
          </View>
        </View>
      )}

      <ShopLocationPicker
        visible={mapOpen}
        onClose={() => setMapOpen(false)}
        onConfirm={handleLocationSelect}
        initial={formData.lat ? { lat: formData.lat, lng: formData.lng } : null}
        radius={formData.radius}
      />
    </AuthShell>
  );
}

const s = StyleSheet.create({
  note: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500, marginTop: 4, lineHeight: 16 },
  section: { fontFamily: fonts.black, fontSize: 13, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  forgot: { alignSelf: "flex-end", fontFamily: fonts.bold, fontSize: 12, color: colors.slate500, padding: 4 },
  switch: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  switchLink: { fontFamily: fonts.bold, color: colors.primary },
  legal: { flexDirection: "row", gap: 12, alignItems: "center" },
  legalLink: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400, textDecorationLine: "underline" },
  legalDot: { color: colors.slate400, fontSize: 11 },
  pin: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 2, borderStyle: "dashed" },
  pinText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  pinOff: { borderColor: colors.slate200, backgroundColor: colors.slate50 },
  pinOn: { borderColor: colors.brand200, backgroundColor: colors.brand50 },
  pinBad: { borderColor: "#FDA4AF", backgroundColor: "#FFF1F2" },
  agree: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500, textAlign: "center", lineHeight: 17 },
  agreeLink: { fontFamily: fonts.semibold, color: colors.primary },
});
