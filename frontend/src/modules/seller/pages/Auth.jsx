import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@core/context/AuthContext";
import { useSettings } from "@core/context/SettingsContext";
import { setActiveRole, ROLES } from "@core/auth/activeRoleStore";
import { UserRole } from "@core/constants/roles";
import SignInCard2 from "@/components/ui/sign-in-card-2";
import {
  Mail,
  Lock,
  User,
  Phone,
  ArrowRight,
  Store,
  ShoppingBag,
  TrendingUp,
  Rocket,
  Globe,
  MapPin,
  LayoutList,
  FileText,
  Upload,
  CheckCircle,
  AlertCircle,
  Navigation,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";
import Lottie from "lottie-react";
import sellerAnimation from "../../../assets/INSTANT_6.json";
import { sellerApi } from "../services/sellerApi";
import MapPicker from "../../../shared/components/MapPicker";
import {
  BUSINESS_PROOF_TYPES,
  documentsOfStep,
  emptyDocuments,
  firstError,
  normalizeGst,
  validateDocumentFile,
  validateSignupStep,
} from "../utils/signupValidation";

// --- Live Standard Input Validation Helpers ---
const isValidEmail = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((val || "").trim());
const isValidPhone = (val) => /^[6-9]\d{9}$/.test((val || "").trim()) || /^\d{10}$/.test((val || "").trim());
const isValidLoginIdentifier = (val) => isValidEmail(val) || isValidPhone(val);
const isValidPassword = (val) => (val || "").trim().length >= 6;
const isValidName = (val) => (val || "").trim().length >= 2;
const isValidShopName = (val) => (val || "").trim().length >= 3;
const isValidPincode = (val) => /^\d{6}$/.test((val || "").trim());

const createInitialVerificationState = () => ({
  status: "idle",
  otp: "",
  token: "",
  isOtpVisible: false,
  isSending: false,
  isVerifying: false,
  verifiedValue: "",
  exists: false,
});

// A message under a field that is empty or wrong (red text).
const FieldError = ({ id, message }) =>
  message ? (
    <p data-testid={`error-${id}`} role="alert" className="mt-1 px-1 text-xs font-semibold text-rose-500 flex items-center gap-1">
      <AlertCircle size={13} className="shrink-0" /> {message}
    </p>
  ) : null;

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

const Auth = () => {
  const [isLogin, setIsLogin] = useState(() => {
    const saved = sessionStorage.getItem("seller_isLogin");
    return saved !== null ? JSON.parse(saved) : true;
  });
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState(() => {
    const savedIsLogin = sessionStorage.getItem("seller_isLogin");
    const initialIsLogin = savedIsLogin !== null ? JSON.parse(savedIsLogin) : true;
    if (!initialIsLogin) {
      const saved = sessionStorage.getItem("seller_formData");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return { ...INITIAL_FORM_DATA, ...parsed, password: "" };
        } catch (e) {}
      }
    }
    return INITIAL_FORM_DATA;
  });

  const [touched, setTouched] = useState({
    email: false,
    phone: false,
    password: false,
    name: false,
    shopName: false,
    pincode: false,
  });

  const [errors, setErrors] = useState({});
  // "What will you sell?": the Header categories the admin has made
  const [sellOptions, setSellOptions] = useState({ status: "loading", list: [] });
  const loadSellOptions = async () => {
    setSellOptions({ status: "loading", list: [] });
    try {
      const res = await sellerApi.signupCategories();
      const list = res.data?.result?.categories || [];
      setSellOptions({ status: "ok", list });
    } catch {
      setSellOptions({ status: "error", list: [] });
    }
  };
  useEffect(() => {
    if (!isLogin) loadSellOptions();
  }, [isLogin]);
  const toggleSelling = (id) => {
    clearError("sellingHeaders");
    setFormData((prev) => {
      const now = Array.isArray(prev.sellingHeaders) ? prev.sellingHeaders : [];
      return { ...prev, sellingHeaders: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] };
    });
  };
  const clearError = (name) => setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));

  const markTouched = (fieldName) => {
    setTouched((prev) => ({ ...prev, [fieldName]: true }));
  };

  const getFieldBorderClass = (fieldName, isValid) => {
    if (errors[fieldName]) {
      return "border-rose-400 bg-rose-50/20 focus:border-rose-500 focus:bg-white";
    }
    if (!touched[fieldName] || !formData[fieldName]) {
      return "border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#E60067]/20 focus:border-[#E60067]";
    }
    return isValid
      ? "border-emerald-500 bg-emerald-50/20 focus:border-emerald-600 focus:bg-white"
      : "border-rose-400 bg-rose-50/20 focus:border-rose-500 focus:bg-white";
  };
  const { login, isAuthenticated, role } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();

  useEffect(() => {
    setActiveRole(ROLES.SELLER);
  }, []);

  useEffect(() => {
    if (isLogin && isAuthenticated && role === 'seller') {
      navigate('/seller', { replace: true });
    }
  }, [isLogin, isAuthenticated, role, navigate]);

  const appName = settings?.appName || "App";
  const logoUrl = settings?.logoUrl || "/logo.png";
  const [signupStep, setSignupStep] = useState(() => {
    const saved = sessionStorage.getItem("seller_signupStep");
    return saved !== null ? JSON.parse(saved) : 1;
  });
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [verifications, setVerifications] = useState(() => {
    const saved = sessionStorage.getItem("seller_verifications");
    if (saved) {
      try { return JSON.parse(saved); } catch(e) {}
    }
    return {
      email: createInitialVerificationState(),
      phone: createInitialVerificationState(),
    };
  });

  useEffect(() => {
    if (isLogin) {
      sessionStorage.removeItem("seller_formData");
      sessionStorage.removeItem("seller_verifications");
      setFormData((prev) => ({
        ...prev,
        email: "",
        password: "",
      }));
    }
  }, []);

  useEffect(() => {
    sessionStorage.setItem("seller_isLogin", JSON.stringify(isLogin));
    if (isLogin) {
      sessionStorage.removeItem("seller_formData");
      sessionStorage.removeItem("seller_verifications");
    }
  }, [isLogin]);

  useEffect(() => {
    if (!isLogin) {
      sessionStorage.setItem("seller_signupStep", JSON.stringify(signupStep));
    } else {
      sessionStorage.removeItem("seller_signupStep");
    }
  }, [signupStep, isLogin]);

  useEffect(() => {
    if (!isLogin) {
      const { password, ...safeDraft } = formData;
      sessionStorage.setItem("seller_formData", JSON.stringify(safeDraft));
    } else {
      sessionStorage.removeItem("seller_formData");
    }
  }, [formData, isLogin]);

  useEffect(() => {
    if (!isLogin) {
      sessionStorage.setItem("seller_verifications", JSON.stringify(verifications));
    } else {
      sessionStorage.removeItem("seller_verifications");
    }
  }, [verifications, isLogin]);
  const [forgotPasswordStep, setForgotPasswordStep] = useState(0);
  const [resetData, setResetData] = useState({
    channel: "email",
    rawValue: "",
    otp: "",
    newPassword: "",
    confirmPassword: "",
    token: "",
    isSending: false,
    isVerifying: false,
    isResetting: false,
  });

  // the map answers "Custom Location" when it could not read the address: that is not an address
  const usableAddress = (a) => (a && String(a).trim() && !/^custom location$/i.test(String(a).trim()) ? String(a).trim() : "");

  const handleLocationSelect = (location) => {
    clearError("location");
    ["locality", "pincode", "city", "state", "address"].forEach(clearError);
    setFormData((prev) => ({
      ...prev,
      lat: location.lat,
      lng: location.lng,
      radius: location.radius,
      // the address boxes are filled from the map (when the map could not read the place, what is typed stays)
      address: usableAddress(location.address) || prev.address,
      locality: location.locality || prev.locality,
      pincode: location.pincode || prev.pincode,
      city: location.city || prev.city,
      state: location.state || prev.state,
    }));
  };

  const [documents, setDocuments] = useState(emptyDocuments());

  const updateVerificationState = (field, updates) => {
    setVerifications((prev) => ({
      ...prev,
      [field]: {
        ...prev[field],
        ...updates,
      },
    }));
  };

  const resetVerificationState = (field) => {
    setVerifications((prev) => ({
      ...prev,
      [field]: createInitialVerificationState(),
    }));
  };

  const getVerificationPayload = (field) => {
    const channel = field === "email" ? "email" : "phone";
    return channel === "email"
      ? { channel, email: formData.email }
      : { channel, phone: formData.phone };
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    markTouched(name);
    clearError(name);
    if (name === "gstNumber") {
      setFormData({ ...formData, gstNumber: normalizeGst(value).slice(0, 15) });
      return;
    }
    if (name === "name") {
      // Owner name: only alphabets and spaces
      const cleaned = value.replace(/[^a-zA-Z\s]/g, "");
      setFormData({ ...formData, [name]: cleaned });
    } else if (name === "email") {
      // Business email: trim leading spaces, disallow spaces inside
      const cleaned = value.replace(/\s+/g, "").toLowerCase();
      if (cleaned !== formData.email) {
        resetVerificationState("email");
      }
      setFormData({ ...formData, [name]: cleaned });
    } else if (name === "phone") {
      // Contact number: only digits, max 10 characters
      const digitsOnly = value.replace(/[^0-9]/g, "").slice(0, 10);
      if (digitsOnly !== formData.phone) {
        resetVerificationState("phone");
      }
      setFormData({ ...formData, [name]: digitsOnly });
    } else if (name === "city" || name === "state") {
      // City & State: only alphabets and spaces
      const cleaned = value.replace(/[^a-zA-Z\s]/g, "");
      setFormData({ ...formData, [name]: cleaned });
    } else if (name === "pincode") {
      const digitsOnly = value.replace(/[^0-9]/g, "").slice(0, 6);
      setFormData({ ...formData, [name]: digitsOnly });
    } else if (name === "password") {
      // Password: allow any characters, min length 6
      setFormData({ ...formData, [name]: value });
    } else {
      setFormData({ ...formData, [name]: value });
    }
  };

  const handleBlur = async (e) => {
    const { name, value } = e.target;
    markTouched(name);
    if (isLogin) return;
    
    if ((name === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) || 
        (name === "phone" && /^\d{10}$/.test(value))) {
      try {
        const res = await sellerApi.checkExists({ [name]: value });
        if (res.data?.result?.exists) {
          updateVerificationState(name, { exists: true });
          toast.error(`A seller with this ${name} already exists.`);
        } else {
          updateVerificationState(name, { exists: false });
        }
      } catch (err) {
        // ignore errors on blur
      }
    }
  };

  const handleDocumentChange = (e, docName) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const problem = validateDocumentFile(docName, file);
    if (problem) {
      setErrors((prev) => ({ ...prev, [docName]: problem }));
      setDocuments((prev) => ({ ...prev, [docName]: null }));
      e.target.value = "";
      toast.error(problem);
      return;
    }
    clearError(docName);
    setDocuments((prev) => ({ ...prev, [docName]: file }));
  };

  const handlePanelWheel = (e) => {
    const panel = e.currentTarget;
    if (panel.scrollHeight <= panel.clientHeight) {
      return;
    }

    e.preventDefault();
    panel.scrollTop += e.deltaY;
  };


  // --- Forgot Password Handlers ---
  const handleSendResetOtp = async (e) => {
    e.preventDefault();
    if (!resetData.rawValue) return;
    setResetData(prev => ({ ...prev, isSending: true }));
    try {
      await sellerApi.sendResetOtp({ channel: resetData.channel, rawValue: resetData.rawValue });
      toast.success(`OTP sent to ${resetData.rawValue}`);
      setForgotPasswordStep(2);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to send OTP");
    } finally {
      setResetData(prev => ({ ...prev, isSending: false }));
    }
  };

  const handleVerifyResetOtp = async (e) => {
    e.preventDefault();
    if (resetData.otp.length !== 4) return;
    setResetData(prev => ({ ...prev, isVerifying: true }));
    try {
      const payload = {
        channel: resetData.channel,
        rawValue: resetData.rawValue,
        otp: resetData.otp
      };
      const response = await sellerApi.verifyResetOtp(payload);
      setResetData(prev => ({ ...prev, token: response.data?.result?.verificationToken || response.data?.result?.token || response.data?.verificationToken }));
      toast.success("OTP verified successfully");
      setForgotPasswordStep(3);
    } catch (error) {
      toast.error(error.response?.data?.message || "Invalid OTP");
    } finally {
      setResetData(prev => ({ ...prev, isVerifying: false }));
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (resetData.newPassword !== resetData.confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    setResetData(prev => ({ ...prev, isResetting: true }));
    try {
      await sellerApi.resetPassword({
        channel: resetData.channel,
        rawValue: resetData.rawValue,
        token: resetData.token,
        newPassword: resetData.newPassword
      });
      toast.success("Password reset successfully. Please login.");
      setForgotPasswordStep(0);
      setResetData({ channel: "email", rawValue: "", otp: "", newPassword: "", confirmPassword: "", token: "", isSending: false, isVerifying: false, isResetting: false });
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to reset password");
    } finally {
      setResetData(prev => ({ ...prev, isResetting: false }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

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
      }

      // Every mandatory field of this step must be filled: a message is shown under each empty field.
      if (!isLogin) {
        const stepErrors = validateSignupStep(signupStep, formData, documents);
        if (Object.keys(stepErrors).length > 0) {
          setErrors(stepErrors);
          toast.error(firstError(stepErrors));
          setIsLoading(false);
          return;
        }
        setErrors({});
      }

      // Basic client-side validation for signup
      if (!isLogin) {
        const email = formData.email || "";
        const phone = formData.phone || "";
        if (!isValidEmail(email)) {
          toast.error("Please enter a valid business email address.");
          setIsLoading(false);
          return;
        }
        if (!isValidPhone(phone)) {
          toast.error("Please enter a valid 10-digit contact number.");
          return;
        }
        // Seller signup has no OTP at all: email and contact number are plain fields. The admin approves the
        // application. Only stop early when the email / number is already registered.
        if (verifications.email.exists) {
          toast.error("A seller with this email already exists.");
          return;
        }
        if (verifications.phone.exists) {
          toast.error("A seller with this phone already exists.");
          return;
        }
      }
      // Password: min 6 characters
      const pwd = (formData.password || "").trim();
      if (pwd.length < 6) {
        toast.error(
          "Password must be at least 6 characters.",
        );
        return;
      }

      if (!isLogin && signupStep < 3) {
        setSignupStep((prev) => prev + 1);
        return;
      }

      setIsLoading(true);
      // Note: backend expects a single address string, derive from city + state
      const address =
        formData.address ||
        [
          formData.locality,
          formData.city,
          formData.state,
          formData.pincode,
        ]
          .filter(Boolean)
          .join(", ");

      const response = isLogin
        ? await sellerApi.login({
          emailOrPhone: formData.email,
          password: formData.password,
        })
        : await (() => {
          const signupPayload = new FormData();

          Object.entries({
            ...formData,
            address,
            lat: formData.lat,
            lng: formData.lng,
            radius: formData.radius,
          }).forEach(([key, value]) => {
            if (key === "sellingHeaders") {
              signupPayload.append(key, JSON.stringify(Array.isArray(value) ? value : []));
            } else if (value !== null && value !== undefined && value !== "") {
              signupPayload.append(key, value);
            }
          });

          Object.entries(documents).forEach(([key, file]) => {
            if (file) {
              signupPayload.append(key, file);
            }
          });

          return sellerApi.signup(signupPayload);
        })();

      if (isLogin) {
        const { token, seller } = response.data.result;
        sessionStorage.removeItem("seller_formData");
        sessionStorage.removeItem("seller_verifications");
        sessionStorage.removeItem("seller_signupStep");
        sessionStorage.removeItem("seller_isLogin");
        login({
          ...seller,
          token,
          role: "seller",
        });
        toast.success("Welcome back, Partner!");
        navigate("/seller", { replace: true });
      } else {
        setIsLogin(true);
        setSignupStep(1);
        setDocuments(emptyDocuments());
        setErrors({});
        setVerifications({
          email: createInitialVerificationState(),
          phone: createInitialVerificationState(),
        });
        setFormData((prev) => ({
          ...prev,
          password: "",
        }));
        toast.success(
          "Application submitted. Login is enabled only after admin approval.",
        );
        navigate("/seller/pending-approval", {
          replace: true,
          state: {
            approvalRequired: true,
            applicationStatus: "pending",
          },
        });
      }
    } catch (error) {
      if (isLogin && error.response?.status === 403) {
        const applicationStatus =
          error.response?.data?.result?.applicationStatus || "pending";
        const rejectionReason =
          error.response?.data?.result?.rejectionReason || "";
        navigate("/seller/pending-approval", {
          replace: true,
          state: {
            approvalRequired: true,
            applicationStatus,
            rejectionReason,
          },
        });
      }
      toast.error(error.response?.data?.message || "Authentication failed");
    } finally {
      setIsLoading(false);
    }
  };

  // One file box (label, chosen file name, message). Used on step 2 (shop photo) and step 3 (documents).
  const renderDocument = (doc) => (
    <div key={doc.id} className="relative">
      {doc.id === "businessProof" && (
        <div className="mb-3">
          <select
            name="businessProofType"
            data-testid="business-proof-type"
            value={formData.businessProofType}
            onChange={handleChange}
            className={`w-full px-4 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold outline-none focus:bg-white transition-all ${formData.businessProofType ? "text-slate-700" : "text-slate-400"} ${errors.businessProofType ? "border-rose-400 bg-rose-50/20" : "border-transparent focus:border-slate-200"}`}>
            <option value="">Select business proof type *</option>
            {BUSINESS_PROOF_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <FieldError id="businessProofType" message={errors.businessProofType} />
        </div>
      )}
      <input
        type="file"
        id={doc.id}
        className="hidden"
        data-testid={`doc-${doc.id}`}
        accept={doc.imageOnly ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf"}
        onChange={(e) => handleDocumentChange(e, doc.id)}
      />
      <label
        htmlFor={doc.id}
        className={`flex items-center justify-between p-3.5 rounded-lg border-2 border-dashed transition-all cursor-pointer ${errors[doc.id]
          ? "border-rose-300 bg-rose-50/40"
          : documents[doc.id]
            ? "border-brand-200 bg-brand-50/50"
            : "border-slate-200 bg-slate-50 hover:border-slate-300"
          }`}>
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-md ${documents[doc.id] ? "bg-brand-100 text-brand-600" : "bg-white text-slate-600 shadow-sm"}`}>
            {documents[doc.id] ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
          </div>
          <div className="text-left">
            <p
              className={`text-xs font-bold ${documents[doc.id] ? "text-brand-700" : "text-slate-600"}`}>
              {doc.label}
              {doc.required ? <span className="text-rose-500"> *</span> : <span className="text-slate-400 font-medium"> (optional)</span>}
            </p>
            <p className="text-xs text-slate-600 font-medium truncate max-w-[220px]">
              {documents[doc.id]
                ? documents[doc.id].name
                : doc.hint}
            </p>
          </div>
        </div>
      </label>
      <FieldError id={doc.id} message={errors[doc.id]} />
    </div>
  );

  // The map pin box: pressing it opens the map. It sits with the shop photo on step 2.
  const renderPinBox = () => (
    <div className="mt-3">
      <button
        type="button"
        data-testid="pin-shop-location"
        onClick={() => setIsMapOpen(true)}
        className={`w-full flex items-center justify-between p-3.5 rounded-lg border-2 border-dashed transition-all cursor-pointer ${errors.location
          ? "border-rose-300 bg-rose-50/40"
          : formData.lat
            ? "border-brand-200 bg-brand-50/50"
            : "border-slate-200 bg-slate-50 hover:border-slate-300"
          }`}>
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-md ${formData.lat ? "bg-brand-100 text-brand-600" : "bg-white text-slate-600 shadow-sm"}`}>
            {formData.lat ? <CheckCircle className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
          </div>
          <div className="text-left">
            <p className={`text-xs font-bold ${formData.lat ? "text-brand-700" : "text-slate-600"}`}>
              {formData.lat ? "Shop location pinned" : "Pin your shop on the map"}
              {!formData.lat && <span className="text-rose-500"> *</span>}
            </p>
            <p className="text-xs text-slate-600 font-medium truncate max-w-[220px]">
              {formData.lat ? `${formData.address || "Location selected"} (${formData.radius}km)` : "Mark the exact place of your shop"}
            </p>
          </div>
        </div>
        {formData.lat && (
          <span className="text-[10px] font-black text-brand-600 bg-brand-100 px-2 py-0.5 rounded-full uppercase tracking-tighter">Pinned</span>
        )}
      </button>
      <FieldError id="location" message={errors.location} />
    </div>

  );

  return (
    <SignInCard2
      showBackButton={false}
      title={isLogin ? "Welcome Back" : `Seller Signup (${signupStep}/3)`}
      subtitle={
        isLogin
          ? "Access your unified Seller Dashboard and manage orders."
          : signupStep === 1
            ? "Register your store and Start Operating instantly."
            : signupStep === 2
              ? "Add your shop photo, pin the shop on the map and check the address."
              : "Upload verification documents to complete your application."
      }
      logoUrl={logoUrl || "/logo.png"}
      appName={appName}
    >

                            {forgotPasswordStep > 0 ? (
                <div className="space-y-4">
                  {forgotPasswordStep === 1 && (
                    <form onSubmit={handleSendResetOtp} className="space-y-4">
                      <div>
                        <div className="relative group">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                            <User size={18} />
                          </div>
                          <input
                            type="text"
                            required
                            placeholder="Email or Phone Number"
                            className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${
                              resetData.rawValue
                                ? isValidLoginIdentifier(resetData.rawValue)
                                  ? "border-emerald-500 bg-emerald-50/20 focus:border-emerald-600 focus:bg-white"
                                  : "border-rose-400 bg-rose-50/20 focus:border-rose-500 focus:bg-white"
                                : "border-transparent focus:bg-white focus:border-slate-200"
                            }`}
                            value={resetData.rawValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              const isPhone = /^\d/.test(val);
                              setResetData({ ...resetData, rawValue: val, channel: isPhone ? 'phone' : 'email' });
                            }}
                          />
                        </div>
                        {resetData.rawValue && (
                          <div className="mt-1.5 px-1 text-xs font-semibold transition-all">
                            {isValidEmail(resetData.rawValue) ? (
                              <span className="text-emerald-600 flex items-center gap-1.5">
                                <CheckCircle size={14} className="shrink-0" /> Standard Email format detected
                              </span>
                            ) : isValidPhone(resetData.rawValue) ? (
                              <span className="text-emerald-600 flex items-center gap-1.5">
                                <CheckCircle size={14} className="shrink-0" /> Standard 10-digit Mobile number detected
                              </span>
                            ) : (
                              <span className="text-rose-500 flex items-center gap-1.5">
                                <AlertCircle size={14} className="shrink-0" /> Enter a valid email or 10-digit phone number
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={resetData.isSending || !isValidLoginIdentifier(resetData.rawValue)}
                        className="w-full flex items-center justify-center gap-2 bg-slate-900 text-white p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {resetData.isSending ? <Loader2 className="w-5 h-5 animate-spin" /> : "Send OTP"}
                        <ArrowRight size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setForgotPasswordStep(0)}
                        className="w-full flex items-center justify-center bg-slate-100 text-slate-700 p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-slate-200 transition-colors"
                      >
                        Back to Login
                      </button>
                    </form>
                  )}
                  {forgotPasswordStep === 2 && (
                    <form onSubmit={handleVerifyResetOtp} className="space-y-4">
                      <div className="relative group">
                        <input
                          type="text"
                          required
                          maxLength={4}
                          placeholder="Enter 4-digit OTP"
                          className="w-full px-6 py-4 text-center tracking-[0.5em] bg-slate-50 border-2 border-transparent rounded-lg text-xl font-black text-slate-700 outline-none focus:bg-white focus:border-slate-200 transition-all placeholder:text-slate-300 placeholder:tracking-normal placeholder:font-bold placeholder:text-sm"
                          value={resetData.otp}
                          onChange={(e) => setResetData({ ...resetData, otp: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={resetData.isVerifying || resetData.otp.length !== 4}
                        className="w-full flex items-center justify-center gap-2 bg-slate-900 text-white p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {resetData.isVerifying ? <Loader2 className="w-5 h-5 animate-spin" /> : "Verify OTP"}
                        <ArrowRight size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setForgotPasswordStep(1)}
                        className="w-full flex items-center justify-center bg-slate-100 text-slate-700 p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-slate-200 transition-colors"
                      >
                        Change Contact Info
                      </button>
                    </form>
                  )}
                  {forgotPasswordStep === 3 && (
                    <form onSubmit={handleResetPassword} className="space-y-4">
                      <div className="relative group">
                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                          <Lock size={18} />
                        </div>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          placeholder="New Password"
                          className="w-full pl-12 pr-14 py-4 bg-slate-50 border-2 border-transparent rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-slate-200 transition-all placeholder:text-slate-300"
                          value={resetData.newPassword}
                          onChange={(e) => setResetData({ ...resetData, newPassword: e.target.value })}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-600 transition-colors px-2"
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                      <div className="relative group">
                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                          <Lock size={18} />
                        </div>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          placeholder="Confirm New Password"
                          className="w-full pl-12 pr-14 py-4 bg-slate-50 border-2 border-transparent rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-slate-200 transition-all placeholder:text-slate-300"
                          value={resetData.confirmPassword}
                          onChange={(e) => setResetData({ ...resetData, confirmPassword: e.target.value })}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={resetData.isResetting}
                        className="w-full flex items-center justify-center gap-2 bg-slate-900 text-white p-4 rounded-xl text-sm font-black uppercase tracking-widest hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {resetData.isResetting ? <Loader2 className="w-5 h-5 animate-spin" /> : "Reset Password"}
                        <ArrowRight size={18} />
                      </button>
                    </form>
                  )}
                </div>
              ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* LOGIN OR SIGNUP STEP 1 */}
                {(isLogin || signupStep === 1) && (
                  <>
                    {!isLogin && (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className="relative group">
                            <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                              <User size={18} />
                            </div>
                            <input
                              type="text"
                              name="name"
                              required
                              maxLength={50}
                              pattern="[a-zA-Z\s]*"
                              placeholder="Owner Name"
                              className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${getFieldBorderClass("name", isValidName(formData.name))}`}
                              value={formData.name}
                              onChange={(e) => {
                                e.target.value = e.target.value.replace(/[^a-zA-Z\s]/g, "");
                                handleChange(e);
                              }}
                              onBlur={handleBlur}
                            />
                          </div>
                          <FieldError id="name" message={errors.name} />
                          {touched.name && formData.name && (
                            <div className="mt-1 px-1 text-xs font-semibold">
                              {isValidName(formData.name) ? (
                                <span className="text-emerald-600 flex items-center gap-1">
                                  <CheckCircle size={13} className="shrink-0" /> Valid Owner Name
                                </span>
                              ) : (
                                <span className="text-rose-500 flex items-center gap-1">
                                  <AlertCircle size={13} className="shrink-0" /> Min 2 letters required
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="relative group">
                            <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                              <Store size={18} />
                            </div>
                            <input
                              type="text"
                              name="shopName"
                              required
                              placeholder="Shop / Business Name"
                              className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${getFieldBorderClass("shopName", isValidShopName(formData.shopName))}`}
                              value={formData.shopName}
                              onChange={handleChange}
                              onBlur={handleBlur}
                            />
                          </div>
                          <FieldError id="shopName" message={errors.shopName} />
                          {touched.shopName && formData.shopName && (
                            <div className="mt-1 px-1 text-xs font-semibold">
                              {isValidShopName(formData.shopName) ? (
                                <span className="text-emerald-600 flex items-center gap-1">
                                  <CheckCircle size={13} className="shrink-0" /> Valid Business Name
                                </span>
                              ) : (
                                <span className="text-rose-500 flex items-center gap-1">
                                  <AlertCircle size={13} className="shrink-0" /> Min 3 characters required
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="relative group">
                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                          <Mail size={18} />
                        </div>
                        <input
                          type={isLogin ? "text" : "email"}
                          name="email"
                          required
                          inputMode={isLogin ? "text" : "email"}
                          autoComplete="email"
                          placeholder={isLogin ? "Email or Phone Number" : "Business Email"}
                          className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${getFieldBorderClass("email", isLogin ? isValidLoginIdentifier(formData.email) : isValidEmail(formData.email))}`}
                          value={formData.email}
                          onChange={handleChange}
                          onBlur={handleBlur}
                        />
                      </div>
                      {!isLogin && <FieldError id="email" message={errors.email} />}
                      {/* Live Validation Feedback for Email / Identifier */}
                      {touched.email && formData.email && (
                        <div className="mt-1.5 px-1 text-xs font-semibold transition-all">
                          {isLogin ? (
                            isValidEmail(formData.email) ? (
                              <span className="text-emerald-600 flex items-center gap-1.5">
                                <CheckCircle size={14} className="shrink-0" /> Standard Email format detected
                              </span>
                            ) : isValidPhone(formData.email) ? (
                              <span className="text-emerald-600 flex items-center gap-1.5">
                                <CheckCircle size={14} className="shrink-0" /> Standard 10-digit Mobile number detected
                              </span>
                            ) : (
                              <span className="text-rose-500 flex items-center gap-1.5">
                                <AlertCircle size={14} className="shrink-0" /> Enter a valid email (e.g. name@domain.com) or 10-digit mobile number
                              </span>
                            )
                          ) : isValidEmail(formData.email) ? (
                            <span className="text-emerald-600 flex items-center gap-1.5">
                              <CheckCircle size={14} className="shrink-0" /> Standard Business Email format
                            </span>
                          ) : (
                            <span className="text-rose-500 flex items-center gap-1.5">
                              <AlertCircle size={14} className="shrink-0" /> Please enter a valid business email address
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {!isLogin && (
                      <>
                        <div>
                          <div className="relative group">
                            <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                              <Phone size={18} />
                            </div>
                            <input
                              type="tel"
                              name="phone"
                              required
                              placeholder="Contact Number"
                              className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${getFieldBorderClass("phone", isValidPhone(formData.phone))}`}
                              value={formData.phone}
                              onChange={handleChange}
                              onBlur={handleBlur}
                            />
                          </div>
                          <FieldError id="phone" message={errors.phone} />
                          {touched.phone && formData.phone && (
                            <div className="mt-1.5 px-1 text-xs font-semibold transition-all">
                              {isValidPhone(formData.phone) ? (
                                <span className="text-emerald-600 flex items-center gap-1.5">
                                  <CheckCircle size={14} className="shrink-0" /> Standard 10-digit Mobile number
                                </span>
                              ) : (
                                <span className="text-rose-500 flex items-center gap-1.5">
                                  <AlertCircle size={14} className="shrink-0" /> Enter a valid 10-digit mobile number ({formData.phone.length}/10)
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    <div>
                      <div className="relative group">
                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                          <Lock size={18} />
                        </div>
                        <input
                          type={showPassword ? "text" : "password"}
                          name="password"
                          required
                          minLength={6}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          className={`w-full pl-12 pr-14 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${getFieldBorderClass("password", isValidPassword(formData.password))}`}
                          value={formData.password}
                          onChange={handleChange}
                          onBlur={handleBlur}
                        />

                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-600 transition-colors px-2"
                          tabIndex={-1}>
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                      {!isLogin && <FieldError id="password" message={errors.password} />}
                      {touched.password && formData.password && (
                        <div className="mt-1.5 px-1 text-xs font-semibold transition-all">
                          {isValidPassword(formData.password) ? (
                            <span className="text-emerald-600 flex items-center gap-1.5">
                              <CheckCircle size={14} className="shrink-0" /> Password format valid ({formData.password.length} characters)
                            </span>
                          ) : (
                            <span className="text-rose-500 flex items-center gap-1.5">
                              <AlertCircle size={14} className="shrink-0" /> Password must be at least 6 characters ({formData.password.length}/6)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {!isLogin && (
                      <div data-testid="selling-section">
                        <p className="text-sm font-black text-slate-600 uppercase tracking-widest mb-2">
                          What will you sell? <span className="text-rose-500">*</span>
                        </p>
                        {sellOptions.status === "loading" && <p className="text-xs font-medium text-slate-500">Loading categories...</p>}
                        {sellOptions.status === "error" && (
                          <p className="text-xs font-semibold text-rose-500">
                            Could not load the categories.{" "}
                            <button type="button" onClick={loadSellOptions} className="underline">Try again</button>
                          </p>
                        )}
                        {sellOptions.status === "ok" && sellOptions.list.length === 0 && (
                          <p className="text-xs font-semibold text-slate-500">No categories are available yet. Please try again later.</p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {sellOptions.list.map((c) => {
                            const on = (formData.sellingHeaders || []).includes(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                data-testid={`sell-chip-${c.name}`}
                                aria-pressed={on}
                                onClick={() => toggleSelling(c.id)}
                                className={`px-3.5 py-2 rounded-full border-2 text-xs font-bold transition-all ${on
                                  ? "border-[#6666FF] bg-[#6666FF] text-white"
                                  : errors.sellingHeaders
                                    ? "border-rose-300 bg-rose-50/40 text-slate-600"
                                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"}`}>
                                {on ? "✓ " : ""}{c.name}
                              </button>
                            );
                          })}
                        </div>
                        <FieldError id="sellingHeaders" message={errors.sellingHeaders} />
                      </div>
                    )}
                    {isLogin && (
                      <div className="flex justify-end mt-1">
                        <button
                          type="button"
                          onClick={() => setForgotPasswordStep(1)}
                          className="text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
                        >
                          Forgot Password?
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* SIGNUP STEP 2 (Shop address and service area) */}
                {!isLogin && signupStep === 2 && (
                  <div className="space-y-4">
                    <div className="pt-2">
                      <p className="text-sm font-black text-slate-600 uppercase tracking-widest mb-3">
                        Shop Photo & Location
                      </p>
                      <div className="space-y-3">
                        {documentsOfStep(2).map((doc) => renderDocument(doc))}
                        {renderPinBox()}
                      </div>
                      <p className="mt-2 text-[11px] font-medium text-slate-500">
                        After you pin the shop, the address boxes below are filled from the map. Please check them and correct them if needed.
                      </p>
                    </div>


                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="relative group">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                            <MapPin size={18} />
                          </div>
                          <input
                            type="text"
                            name="locality"
                            required
                            placeholder="Locality / Area"
                            className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white transition-all placeholder:text-slate-300 ${errors.locality ? "border-rose-400 bg-rose-50/20" : "border-transparent focus:border-slate-200"}`}
                            value={formData.locality}
                            onChange={handleChange}
                          />
                        </div>
                        <FieldError id="locality" message={errors.locality} />
                      </div>
                      <div>
                        <div className="relative group">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                            <MapPin size={18} />
                          </div>
                          <input
                            type="text"
                            name="pincode"
                            required
                            placeholder="Pincode"
                            className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300 ${getFieldBorderClass("pincode", isValidPincode(formData.pincode))}`}
                            value={formData.pincode}
                            onChange={handleChange}
                            onBlur={handleBlur}
                          />
                        </div>
                        <FieldError id="pincode" message={errors.pincode} />
                        {touched.pincode && formData.pincode && (
                          <div className="mt-1 px-1 text-xs font-semibold">
                            {isValidPincode(formData.pincode) ? (
                              <span className="text-emerald-600 flex items-center gap-1">
                                <CheckCircle size={13} className="shrink-0" /> Valid 6-digit Pincode
                              </span>
                            ) : (
                              <span className="text-rose-500 flex items-center gap-1">
                                <AlertCircle size={13} className="shrink-0" /> Pincode must be 6 digits ({formData.pincode.length}/6)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="relative group">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                            <MapPin size={18} />
                          </div>
                          <input
                            type="text"
                            name="city"
                            required
                            placeholder="City"
                            className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white transition-all placeholder:text-slate-300 ${errors.city ? "border-rose-400 bg-rose-50/20" : "border-transparent focus:border-slate-200"}`}
                            value={formData.city}
                            onChange={handleChange}
                          />
                        </div>
                        <FieldError id="city" message={errors.city} />
                      </div>
                      <div>
                        <div className="relative group">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                            <MapPin size={18} />
                          </div>
                          <input
                            type="text"
                            name="state"
                            required
                            placeholder="State"
                            className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white transition-all placeholder:text-slate-300 ${errors.state ? "border-rose-400 bg-rose-50/20" : "border-transparent focus:border-slate-200"}`}
                            value={formData.state}
                            onChange={handleChange}
                          />
                        </div>
                        <FieldError id="state" message={errors.state} />
                      </div>
                    </div>

                    <div>
                      <div className="relative group">
                        <div className="absolute left-5 top-5 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                          <MapPin size={18} />
                        </div>
                        <textarea
                          name="address"
                          rows={3}
                          required
                          placeholder="Full address"
                          className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white transition-all placeholder:text-slate-300 resize-none ${errors.address ? "border-rose-400 bg-rose-50/20" : "border-transparent focus:border-slate-200"}`}
                          value={formData.address}
                          onChange={handleChange}
                        />
                      </div>
                      <FieldError id="address" message={errors.address} />
                    </div>
                  </div>
                )}

                {/* SIGNUP STEP 3 (Verification documents) */}
                {!isLogin && signupStep === 3 && (
                  <div className="space-y-4">
                    <div className="pt-2">
                      <p className="text-sm font-black text-slate-600 uppercase tracking-widest mb-3">
                        Verification Details
                      </p>
                      <div className="mb-4">
                        <div className="relative group">
                          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-violet-600 transition-colors">
                            <FileText size={18} />
                          </div>
                          <input
                            type="text"
                            name="gstNumber"
                            required
                            maxLength={15}
                            autoCapitalize="characters"
                            placeholder="GST Number * (15 characters)"
                            data-testid="gst-number"
                            className={`w-full pl-12 pr-6 py-4 bg-slate-50 border-2 rounded-lg text-sm font-bold text-slate-700 outline-none focus:bg-white transition-all placeholder:text-slate-300 uppercase ${errors.gstNumber ? "border-rose-400 bg-rose-50/20" : "border-transparent focus:border-slate-200"}`}
                            value={formData.gstNumber}
                            onChange={handleChange}
                          />
                        </div>
                        <FieldError id="gstNumber" message={errors.gstNumber} />
                      </div>
                      <p className="text-sm font-black text-slate-600 uppercase tracking-widest mb-3">
                        Documents
                      </p>
                      <div className="space-y-3">
                        {documentsOfStep(3).map((doc) => renderDocument(doc))}
                      </div>
                    </div>
                  </div>
                )}

                {!isLogin && signupStep === 3 && (
                  <p className="text-[11px] text-slate-500 text-center leading-relaxed px-1">
                    By submitting your application, you agree to the{" "}
                    <a
                      href="/seller/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#6666FF] hover:underline font-semibold">
                      Seller Terms & Conditions
                    </a>{" "}
                    and{" "}
                    <a
                      href="/seller/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#6666FF] hover:underline font-semibold">
                      Seller Privacy Policy
                    </a>
                    .
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  {!isLogin && signupStep > 1 && (
                    <button
                      type="button"
                      onClick={() => setSignupStep((prev) => Math.max(1, prev - 1))}
                      className="w-1/3 bg-slate-100 text-slate-600 rounded-xl py-3.5 text-xs font-bold transition-all hover:bg-slate-200">
                      BACK
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isLoading}
                    className={`${!isLogin && signupStep > 1 ? "w-2/3" : "w-full"} relative bg-gradient-to-r from-[#7777FF] via-[#6666FF] to-[#5555EE] hover:from-[#6666FF] hover:to-[#4F4FDD] text-white font-bold py-3.5 px-6 rounded-xl transition-all shadow-md shadow-[#6666FF]/25 focus:outline-none focus:ring-2 focus:ring-[#6666FF]/30 active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2 group`}>
                    {isLoading
                      ? "WORKING..."
                      : isLogin
                        ? "ENTER DASHBOARD"
                        : signupStep < 3
                          ? "NEXT STEP"
                          : "SUBMIT APPLICATION"}
                    <ArrowRight
                      className="group-hover:translate-x-1 transition-transform"
                      size={18}
                    />
                  </button>
                </div>
              </form>
              )}

              <div className="mt-6 text-center space-y-3">
                <p className="text-slate-500 text-xs font-medium">
                  {isLogin ? "New to the platform? " : "Already part of us? "}
                  <button
                    type="button"
                    onClick={() => {
                      const nextIsLogin = !isLogin;
                      setIsLogin(nextIsLogin);
                      setSignupStep(1);
                      setVerifications({
                        email: createInitialVerificationState(),
                        phone: createInitialVerificationState(),
                      });
                      if (nextIsLogin) {
                        sessionStorage.removeItem("seller_formData");
                        sessionStorage.removeItem("seller_verifications");
                        setFormData(INITIAL_FORM_DATA);
                      } else {
                        setFormData((prev) => ({ ...prev, password: "" }));
                      }
                    }}
                    className="text-primary hover:underline font-bold transition-colors">
                    {isLogin ? "Register Store" : "Sign In"}
                  </button>
                </p>
                <div className="flex items-center justify-center gap-3 text-[11px] text-slate-400">
                  <a
                    href="/seller/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-slate-600 underline">
                    Seller Terms
                  </a>
                  <span>•</span>
                  <a
                    href="/seller/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-slate-600 underline">
                    Seller Privacy Policy
                  </a>
                </div>
              </div>

      {isMapOpen && (
        <MapPicker
          isOpen={isMapOpen}
          onClose={() => setIsMapOpen(false)}
          onConfirm={handleLocationSelect}
          preferCurrentLocationOnOpen={true}
          initialLocation={
            formData.lat ? { lat: formData.lat, lng: formData.lng } : null
          }
          initialRadius={formData.radius}
        />
      )}
    </SignInCard2>
  );
};

export default Auth;
