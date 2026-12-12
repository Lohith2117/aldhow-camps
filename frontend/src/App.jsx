import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Building2, Users, ShieldCheck, Eye, EyeOff, LogOut, Plus, Search,
  Download, CheckCircle2, AlertCircle, UserPlus, KeyRound, Bed,
  Home, RefreshCw, X, FileSpreadsheet, BarChart3, Plane,
  Receipt, Printer, Edit3, ArrowRightLeft, History, MapPin, 
  Tag, Layers, FileUp, Wrench, ShieldAlert, FileCheck, AlertTriangle, Archive
} from 'lucide-react';
import ExcelJS from 'exceljs';
import dhowLogoImg from './assets/dhow-logo.png';
import { apiFetch } from './utils/api';

import { printFormattedElement, setFormFooter } from './utils/reportGenerators';
import { EmployeePhoto, PhotoPicker, persistEmployeePhoto } from './components/EmployeePhoto';
import OccupantHistoryModal from './components/OccupantHistoryModal';
import { toDay, dayToIso, parsePeriod, periodLabel, chargesForMonth, monthsOfStay, buildPieces } from './utils/billing';

import InvoicingTab from './components/InvoicingTab';
import ReportsTab from './components/ReportsTab';
import ActivityLogTab from './components/ActivityLogTab';
import ApprovalsAndTablesTab from './components/ApprovalsAndTablesTab';

const DhowLogo = ({ className = "h-8 w-auto" }) => (
  <img src={dhowLogoImg} alt="Dhow Engineering" className={className} />
);

/* unused safeLoad removed */
const _safeLoad = (key, fallback) => {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch (err) {
    console.warn(`Corrupt storage key "${key}" detected. Resetting to fallback.`);
    localStorage.removeItem(key);
    return fallback;
  }
};

let syncFailCount = 0;
const statusLabel = (st) => (st === 'RTD - Others' ? 'Left Camp (Others)' : st);

export default function App() {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const session = sessionStorage.getItem('dhow_session');
      return session ? JSON.parse(session).user : null;
    } catch (e) { return null; }
  });
  
  const [camps, setCamps] = useState([]);
  const [occupants, setOccupants] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [divisions, setDivisions] = useState(['IDS', 'MEP', 'CIVIL', 'OIL & GAS', 'MARINE']);
  const [leaveLogs, setLeaveLogs] = useState([]);
  const [rtdLogs, setRtdLogs] = useState([]);
  const [transferRequests, setTransferRequests] = useState([]);
  const [otherCosts, setOtherCosts] = useState([]);
  const [extraInvoiceLines, setExtraInvoiceLines] = useState([]);
  const [savedRates, setSavedRates] = useState({ nonManual: 120, manual: 45 });
  const ratesDirty = useRef(false);
  const [appSettings, setAppSettings] = useState({ masterCostCenter: '1ACD000', defaultCampArea: '' });
  const masterCostCenter = appSettings.masterCostCenter || '1ACD000';
  const [formSettings, setFormSettings] = useState({ issueNo: 'Issue 2.0', issueDate: '13-Apr-2025', formNo: 'MSP 150/ Form 04' });
  const [footerDraft, setFooterDraft] = useState(null);
  useEffect(() => { setFormFooter(formSettings); }, [formSettings]);
  const previewFooter = (formNo) => (
    <div className="flex justify-between items-center pt-2 text-[11px]">
      <span>{formSettings.issueNo}/ {formSettings.issueDate}</span>
      <span>Page 1 of 1</span>
      <span>{formNo}</span>
    </div>
  );
  const [extraInvoiceModal, setExtraInvoiceModal] = useState(null);
  const [historyOccupant, setHistoryOccupant] = useState(null);
  const [extraInvoiceCategory, setExtraInvoiceCategory] = useState('Transport');
  const [extraLineForm, setExtraLineForm] = useState({ description: '', quantity: '1', unitRateKwd: '' });
  const [activityLogs, setActivityLogs] = useState([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState([]);
  const [misconductLogs, setMisconductLogs] = useState([]);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');

  // Navigation
  const [activeTab, setActiveTab] = useState('map');
  const readSaved = (key, fallback) => { try { const v = sessionStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } };
  const [selectedCampId, setSelectedCampId] = useState(() => readSaved('dhow_selected_camp', null));
  const [selectedFloorNo, setSelectedFloorNo] = useState(() => Number(readSaved('dhow_selected_floor', 1)) || 1);
  useEffect(() => { try { if (selectedCampId) sessionStorage.setItem('dhow_selected_camp', selectedCampId); } catch (e) {} }, [selectedCampId]);
  useEffect(() => { try { sessionStorage.setItem('dhow_selected_floor', String(selectedFloorNo)); } catch (e) {} }, [selectedFloorNo]);

  // Invoicing & Rate Card
  const [billingPeriod, setBillingPeriod] = useState('November 2026');
  const [rates, setRates] = useState({ nonManual: 120, manual: 45 });
  const [selectedInvoiceModal, setSelectedInvoiceModal] = useState(null);

  // Search & Filters
  const [universalSearchQuery, setUniversalSearchQuery] = useState('');
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [divisionFilter, setDivisionFilter] = useState('ALL');
  const [productiveTypeFilter, setProductiveTypeFilter] = useState('ALL');

  // Modals & Drawers
  const [viewingEmployeeDossier, setViewingEmployeeDossier] = useState(null);
  const [editingEmployeeModal, setEditingEmployeeModal] = useState(null);
  const [showPreAddEmployeeModal, setShowPreAddEmployeeModal] = useState(false);
  const [relocatingOccupant, setRelocatingOccupant] = useState(null);
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [manageOccupantModal, setManageOccupantModal] = useState(null);
  const [showLeaveModal, setShowLeaveModal] = useState(null);
  const [showReturnJobModal, setShowReturnJobModal] = useState(null);
  const [showRtdModal, setShowRtdModal] = useState(null);
  const [showTransferRequestModal, setShowTransferRequestModal] = useState(null);
  const [showAddCampModal, setShowAddCampModal] = useState(false);
  const [editingCampModal, setEditingCampModal] = useState(null);
  const [showManageCostCentersModal, setShowManageCostCentersModal] = useState(false);

  const [reportPreviewModal, setReportPreviewModal] = useState(null);
  const [showAddFloorConfigModal, setShowAddFloorConfigModal] = useState(false);
  const [decommissionLockoutModal, setDecommissionLockoutModal] = useState(null);
  const [newFloorDraft, setNewFloorDraft] = useState({ flatsCount: 3, nonManualFlats: 1 });
  const [newDivisionInput, setNewDivisionInput] = useState('');

  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [excelParsedRows, setExcelParsedRows] = useState([]);
  const [excelImportFileName, setExcelImportFileName] = useState('');
  const [excelImportStats, setExcelImportStats] = useState({ total: 0, valid: 0, errors: 0 });
  const excelFileInputRef = useRef(null);

  const [showMisconductModal, setShowMisconductModal] = useState(false);
  const [misconductForm, setMisconductForm] = useState({
    employeeId: '', employeeName: '', title: '', division: '', costCenter: '', campNo: 'CAMP-01', roomNo: '', contactNo: '+965 ', incidentDate: todayStr, incidentTime: '14:00', incidentLocation: 'Accommodation Quarters', typeOfViolation: 'Camp Quiet Hours & Residential Safety Violation', description: '', witnessName: '', witnessId: '', witnessRoom: '', witnessPhone: '+965 ', reportedBy: 'Camp Supervisor', remarks: 'Referred to HR Disciplinary Committee'
  });

  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [maintenanceForm, setMaintenanceForm] = useState({
    date: todayStr, month: 'November', issueDetails: '', reportedByEmpId: '', employeeName: '', floorNo: 1, flatCode: '', roomNo: '', areaFacility: 'Bedroom AC / Electrical', inspectedBy: 'Camp Facilities Supervisor', actionTakenBy: 'Maintenance Team', status: 'Pending', replacedMaterialCost: '0.000', chargeToEmpId: 'N/A (Wear & Tear)', remarks: ''
  });

  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [editUserForm, setEditUserForm] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState(null);
  const [targetUserForReset, setTargetUserForReset] = useState(null);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [confirmPasswordValue, setConfirmPasswordValue] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState('');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [preAddForm, setPreAddForm] = useState({
    employeeId: '', employeeName: '', nationality: 'India', title: 'Site Engineer', productiveType: 'Direct Employee (DE)', roomGrade: 'Manual', division: 'IDS', costCenter: '1IDS038-KIPIC', passportNo: '', civilId: '', mobileNo: '+965 ', emergencyContactName: '', emergencyContactPhone: '+965 ', entryDate: todayStr
  });

  const [checkInForm, setCheckInForm] = useState({
    campId: 'camp-1', floorNo: 1, flatCode: '1-01-01-NM', roomNo: '1-01-01-B', roomGrade: 'Non-Manual', productiveType: 'Direct Employee (DE)', arrivalType: 'Local Residency Transfer', docRef: '150-04', employeeId: '', employeeName: '', nationality: 'India', title: 'Site Engineer', division: 'IDS', costCenter: '1IDS038-KIPIC', passportNo: '', civilId: '', mobileNo: '+965 ', emergencyContactName: '', emergencyContactPhone: '+965 ', homeCountryAddress: '', entryDate: todayStr, materials: { mattress: true, pillow: true, bedsheet: true, blanket: true }
  });

  const [relocationForm, setRelocationForm] = useState({
    targetCampId: '', targetFloorNo: '', targetFlatCode: '', targetRoomNo: '', transferDate: todayStr, docRef: 'REL-2026-01', reason: 'Project Site Reallocation'
  });

  const [leaveForm, setLeaveForm] = useState({ startDate: todayStr, expectedEndDate: todayStr, afrLogNo: 'LOG-VAC', remarks: 'Annual Vacation', leftCampDate: '', stayedInCamp: false });
  const [returnJobForm, setReturnJobForm] = useState({ actualReturnDate: todayStr, remarks: 'Returned on schedule' });
  
  const [rtdForm, setRtdForm] = useState({ rtdType: 'Resigned', rtdDate: todayStr, afrExitRef: 'EXIT-RTD', reason: '' });
  const [transferRequestForm, setTransferRequestForm] = useState({ toCostCenter: '1MEP019-KNPC', toDivision: 'MEP', reason: 'Reassigned to new project site' });
  const [newCostCenterForm, setNewCostCenterForm] = useState({ code: '', name: '', division: 'IDS' });

  const [newCampForm, setNewCampForm] = useState({
    campNo: '', campArea: '', campDigit: '', startingFloorNo: 1, campStartDate: todayStr, floorsCount: 3, roomsPerFlat: 3,
    incharge1Name: '', incharge1Contact: '', incharge2Name: '', incharge2Contact: '',
    floorConfigs: [
      { floorNo: 1, flatsCount: 2, nonManualFlats: 1 },
      { floorNo: 2, flatsCount: 3, nonManualFlats: 0 },
      { floorNo: 3, flatsCount: 3, nonManualFlats: 0 }
    ]
  });

  const [newUserForm, setNewUserForm] = useState({ staffId: '', name: '', email: '', password: '', title: '', role: 'CAMP_EDITOR', campScope: 'ALL', canManageUsers: false, canAddCamps: false, canDeleteCamps: true, canEditOccupants: true, canExportReports: true, canApproveTransfers: false });

  const syncCloudDatabase = async () => {
    if (!currentUser) return;
    try {
      setIsSyncing(true);
      const data = await apiFetch('bootstrap', 'GET');
      syncFailCount = 0;
      setSyncError('');
      if (data) {
        setUsers(data.users || []);
        setOccupants(data.occupants || []);
        setCamps(data.camps || []);
        // the sync runs from a timer, so decide from the latest selection (not the one captured at login)
        if (data.camps && data.camps.length > 0) setSelectedCampId(prev => (prev && data.camps.some(c => c.id === prev) ? prev : data.camps[0].id));
        setCostCenters(data.costCenters || []);
        setLeaveLogs(data.leaveLogs || []);
        setRtdLogs(data.rtdLogs || []);
        setTransferRequests(data.transferRequests || []);
        setActivityLogs(data.activityLogs || []);
        setOtherCosts(data.otherCosts || []);
        setExtraInvoiceLines(data.extraInvoiceLines || []);
        if (data.formSettings) setFormSettings(data.formSettings);
        if (data.appSettings) setAppSettings(data.appSettings);
        if (data.rates) {
          setSavedRates(data.rates);
          if (!ratesDirty.current) setRates(data.rates);
        }
        setMaintenanceLogs(data.maintenanceLogs || []);
        setMisconductLogs(data.misconductLogs || []);
        
        const divs = Array.from(new Set((data.costCenters || []).map(c => c.division)));
        if (divs.length > 0) setDivisions(prev => Array.from(new Set([...prev, ...divs])));
      }
    } catch (err) {
      console.error(err);
      syncFailCount += 1;
      if (syncFailCount >= 2) setSyncError(err?.message || 'Cannot reach server');
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    syncCloudDatabase();
    const interval = setInterval(syncCloudDatabase, 30000);
    const handleFocus = () => syncCloudDatabase();
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [currentUser]);

  const [captcha, setCaptcha] = useState({ token: '', image: '' });
  const [captchaInput, setCaptchaInput] = useState('');
  const loadCaptcha = async () => {
    setCaptchaInput('');
    try {
      const r = await fetch('/api/auth/captcha');
      const d = await r.json();
      setCaptcha({ token: d.token, image: d.image });
    } catch (err) { setCaptcha({ token: '', image: '' }); }
  };
  useEffect(() => { if (!currentUser) loadCaptcha(); }, [currentUser]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: loginEmail.trim(), password: loginPassword, captchaToken: captcha.token, captchaAnswer: captchaInput.trim() })
      });
      const data = await response.json();
      if (!response.ok) { loadCaptcha(); throw new Error(data.error || 'Login failed'); }
      sessionStorage.setItem('dhow_session', JSON.stringify(data));
      setCurrentUser(data.user);
    } catch (err) {
      setLoginError(err.message || 'Invalid credentials');
    } finally {
      setLoginLoading(false);
    }
  };

  useEffect(() => {
    const onExpired = () => {
      setCurrentUser(null);
      setActiveTab('map');
      setLoginError('Your session has expired. Please sign in again.');
    };
    window.addEventListener('dhow-session-expired', onExpired);
    return () => window.removeEventListener('dhow-session-expired', onExpired);
  }, []);

  const handleLogout = () => {
    setCurrentUser(null);
    sessionStorage.removeItem('dhow_session');
    setActiveTab('map');
  };

  const activeCamps = useMemo(() => camps.filter(c => c.status !== 'Decommissioned'), [camps]);
  const activeCamp = useMemo(() => activeCamps.find(c => c.id === selectedCampId) || activeCamps[0] || camps[0], [activeCamps, camps, selectedCampId]);
  const activeFloor = useMemo(() => activeCamp?.floors.find(f => f.floorNo === selectedFloorNo) || activeCamp?.floors[0], [activeCamp, selectedFloorNo]);

  const globalStats = useMemo(() => {
    let totalFlats = 0; let totalRooms = 0; let totalBeds = 0; let occupiedBeds = 0;
    activeCamps.forEach(c => {
      c.floors.forEach(fl => {
        totalFlats += fl.flats.length;
        fl.flats.forEach(ft => {
          totalRooms += ft.rooms.length;
          ft.rooms.forEach(rm => {
            totalBeds += rm.capacity;
            occupiedBeds += rm.occupants.length;
          });
        });
      });
    });

    const activeStaff = occupants.filter(o => !o.employeeStatus.startsWith('RTD'));
    const onJobCount = activeStaff.filter(o => o.employeeStatus === 'On Job').length;
    const onLeaveCount = activeStaff.filter(o => o.employeeStatus === 'On Leave').length;
    const unassignedCount = activeStaff.filter(o => o.employeeStatus === 'Unassigned').length;
    const freeBeds = Math.max(0, totalBeds - occupiedBeds);
    const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

    return { campsCount: activeCamps.length, totalFlats, totalRooms, totalBeds, occupiedBeds, freeBeds, occupancyPct, activeStaffCount: activeStaff.length, onJobCount, onLeaveCount, unassignedCount };
  }, [activeCamps, occupants]);

  const universalSearchResults = useMemo(() => {
    const q = universalSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return occupants.filter(occ =>
      occ.employeeId.toLowerCase().includes(q) || occ.employeeName.toLowerCase().includes(q) ||
      (occ.civilId && occ.civilId.toString().includes(q)) || (occ.passportNo && occ.passportNo.toLowerCase().includes(q)) ||
      (occ.nationality && occ.nationality.toLowerCase().includes(q)) || (occ.mobileNo && occ.mobileNo.includes(q)) ||
      (occ.productiveType && occ.productiveType.toLowerCase().includes(q))
    ).slice(0, 8);
  }, [occupants, universalSearchQuery]);

  const filteredOccupants = useMemo(() => {
    return occupants.filter(occ => {
      const q = searchTerm.toLowerCase();
      const matchesSearch = occ.employeeName.toLowerCase().includes(q) || occ.employeeId.toLowerCase().includes(q) ||
        (occ.nationality && occ.nationality.toLowerCase().includes(q)) || (occ.civilId && occ.civilId.toString().includes(q)) ||
        (occ.passportNo && occ.passportNo.toLowerCase().includes(q)) || (occ.mobileNo && occ.mobileNo.toLowerCase().includes(q)) ||
        (occ.flatCode && occ.flatCode.toLowerCase().includes(q)) || (occ.roomNo && occ.roomNo.toLowerCase().includes(q));

      const matchesStatus = statusFilter === 'ALL' || occ.employeeStatus === statusFilter;
      const matchesDivision = divisionFilter === 'ALL' || occ.division === divisionFilter;
      const matchesProductiveType = productiveTypeFilter === 'ALL' || (occ.productiveType || 'Direct Employee (DE)') === productiveTypeFilter;
      return matchesSearch && matchesStatus && matchesDivision && matchesProductiveType;
    });
  }, [occupants, searchTerm, statusFilter, divisionFilter, productiveTypeFilter]);

  const projectInvoicingData = useMemo(() => {
    const { year, monthIdx } = parsePeriod(billingPeriod);
    const todayDay = toDay(todayStr);

    const costCenterMap = {};

    costCenters.forEach(cc => {
      if (cc.status === 'Active') {
        costCenterMap[cc.code] = {
          costCenter: cc.code, projectName: cc.name, division: cc.division,
          totalOccupants: 0, nonManualBeds: 0, manualBeds: 0, nonManualAmountFils: 0, manualAmountFils: 0,
          otherCostFils: Math.round(Number(otherCosts.find(oc => oc.costCenter === cc.code && oc.billingPeriod === billingPeriod)?.otherCostKwd || 0) * 1000),
          otherCostDesc: otherCosts.find(oc => oc.costCenter === cc.code && oc.billingPeriod === billingPeriod)?.otherCostDescription || '',
          totalAmountFils: 0, occupants: [], occupantRows: []
        };
      }
    });

    occupants.forEach(occ => {
      chargesForMonth(occ, year, monthIdx, rates, todayDay).forEach(row => {
        const target = costCenterMap[row.cc];
        if (!target) return;
        if (row.grade === 'Non-Manual') {
          target.nonManualBeds += 1;
          target.nonManualAmountFils += row.amountFils;
        } else {
          target.manualBeds += 1;
          target.manualAmountFils += row.amountFils;
        }
        if (!target.occupants.includes(occ)) {
          target.occupants.push(occ);
          target.totalOccupants += 1;
        }
        target.occupantRows.push({ employeeId: occ.employeeId, employeeName: occ.employeeName, roomNo: row.roomNo, grade: row.grade, days: row.days });
      });
    });

    const items = Object.values(costCenterMap).map(item => ({
      ...item,
      occupantRows: [...item.occupantRows].sort((a, b) => String(a.roomNo).localeCompare(String(b.roomNo)) || String(a.employeeId).localeCompare(String(b.employeeId))),
      nonManualAmountKWD: item.nonManualAmountFils / 1000,
      manualAmountKWD: item.manualAmountFils / 1000,
      otherCostKWD: item.otherCostFils / 1000,
      totalAmountKWD: (item.nonManualAmountFils + item.manualAmountFils + item.otherCostFils) / 1000,
      nonManualBeds: Math.round(item.nonManualBeds * 10) / 10,
      manualBeds: Math.round(item.manualBeds * 10) / 10
    }));

    const grandTotalKWD = items.reduce((acc, curr) => acc + curr.totalAmountKWD, 0);
    const totalNonManualKWD = items.reduce((acc, curr) => acc + curr.nonManualAmountKWD, 0);
    const totalManualKWD = items.reduce((acc, curr) => acc + curr.manualAmountKWD, 0);
    const totalOthersKWD = items.reduce((acc, curr) => acc + curr.otherCostKWD, 0);

    return { items, grandTotalKWD, totalNonManualKWD, totalManualKWD, totalOthersKWD };
  }, [occupants, costCenters, rates, otherCosts, billingPeriod, todayStr]);

  const openAddCampModal = () => {
    const used = camps.map(c => parseInt((String(c.campNo).match(/\d+/) || ['0'])[0], 10) || 0);
    const next = (used.length ? Math.max(...used) : 0) + 1;
    setNewCampForm(prev => ({ ...prev, campNo: `CAMP-${String(next).padStart(2, '0')}`, campArea: appSettings.defaultCampArea || '', campDigit: String(next) }));
    setShowAddCampModal(true);
  };

  const handleFloorsCountChange = (count) => {
    const val = Math.max(1, Math.min(20, parseInt(count, 10) || 1));
    setNewCampForm(prev => {
      const currentConfigs = [...prev.floorConfigs];
      if (val > currentConfigs.length) {
        for (let i = currentConfigs.length + 1; i <= val; i++) {
          const lastNo = currentConfigs.length ? Number(currentConfigs[currentConfigs.length - 1].floorNo) || currentConfigs.length : 0;
          currentConfigs.push({ floorNo: lastNo + 1, flatsCount: 3, nonManualFlats: 0 });
        }
      } else if (val < currentConfigs.length) {
        currentConfigs.length = val;
      }
      return { ...prev, floorsCount: val, floorConfigs: currentConfigs };
    });
  };

  const handleOpenAddFloorConfig = () => {
    if (!editingCampModal) return;
    const existingNos = editingCampModal.floors.map(f => Number(f.floorNo)).sort((a, b) => a - b);
    const suggested = (existingNos.length ? existingNos[existingNos.length - 1] : 0) + 1;
    const typed = window.prompt(`Enter the floor number to add.\nFloors already in this camp: ${existingNos.join(', ') || 'none'}`, String(suggested));
    if (typed === null) return;
    const nextFloorNo = parseInt(typed, 10);
    if (!Number.isInteger(nextFloorNo) || nextFloorNo < 1 || nextFloorNo > 99) { alert('Please enter a floor number between 1 and 99.'); return; }
    if (existingNos.includes(nextFloorNo)) { alert(`Floor ${nextFloorNo} already exists in this camp.`); return; }
    const campDigit = editingCampModal.campDigit || editingCampModal.campNo.replace(/\D/g, '') || '1';
    const flStr = String(nextFloorNo).padStart(2, '0');
    const newFlats = [
      { flatNo: 1, flatCode: `${campDigit}-${flStr}-01-NM`, roomGrade: 'Non-Manual', rooms: [{ roomNo: `${campDigit}-${flStr}-01-A`, capacity: 2, occupants: [] }, { roomNo: `${campDigit}-${flStr}-01-B`, capacity: 2, occupants: [] }] },
      { flatNo: 2, flatCode: `${campDigit}-${flStr}-02-M`, roomGrade: 'Manual', rooms: [{ roomNo: `${campDigit}-${flStr}-02-A`, capacity: 3, occupants: [] }, { roomNo: `${campDigit}-${flStr}-02-B`, capacity: 3, occupants: [] }, { roomNo: `${campDigit}-${flStr}-02-C`, capacity: 3, occupants: [] }] },
      { flatNo: 3, flatCode: `${campDigit}-${flStr}-03-M`, roomGrade: 'Manual', rooms: [{ roomNo: `${campDigit}-${flStr}-03-A`, capacity: 3, occupants: [] }, { roomNo: `${campDigit}-${flStr}-03-B`, capacity: 3, occupants: [] }, { roomNo: `${campDigit}-${flStr}-03-C`, capacity: 3, occupants: [] }] }
    ];
    setEditingCampModal(prev => ({ ...prev, floors: [...prev.floors, { floorNo: nextFloorNo, flats: newFlats }].sort((a, b) => Number(a.floorNo) - Number(b.floorNo)) }));
  };

  const handleRemoveTopFloorDraft = () => {
    if (!editingCampModal || editingCampModal.floors.length <= 1) return;
    const lastFloor = editingCampModal.floors[editingCampModal.floors.length - 1];
    let hasOccupants = false;
    lastFloor.flats.forEach(fl => { fl.rooms.forEach(rm => { if (rm.occupants && rm.occupants.length > 0) hasOccupants = true; }); });
    if (hasOccupants) { alert(`Cannot remove Floor ${lastFloor.floorNo} because it contains active occupants. Please relocate them first.`); return; }
    setEditingCampModal(prev => ({ ...prev, floors: prev.floors.slice(0, -1) }));
  };

  const handleAddFlatWithGrade = (floorNo, grade) => {
    if (!editingCampModal) return;
    const targetFloor = editingCampModal.floors.find(f => f.floorNo === floorNo);
    if (!targetFloor) return;
    const nextFlatNo = targetFloor.flats.length + 1;
    const campDigit = editingCampModal.campDigit || '1';
    const flStr = String(floorNo).padStart(2, '0');
    const flatStr = String(nextFlatNo).padStart(2, '0');
    const isNM = grade === 'Non-Manual';
    const gradeInitial = isNM ? 'NM' : 'M';
    const capacity = isNM ? 2 : 3;
    const newFlat = {
      flatNo: nextFlatNo, flatCode: `${campDigit}-${flStr}-${flatStr}-${gradeInitial}`, roomGrade: grade,
      rooms: [ { roomNo: `${campDigit}-${flStr}-${flatStr}-A`, capacity, occupants: [] }, { roomNo: `${campDigit}-${flStr}-${flatStr}-B`, capacity, occupants: [] }, { roomNo: `${campDigit}-${flStr}-${flatStr}-C`, capacity, occupants: [] } ]
    };
    setEditingCampModal(prev => ({ ...prev, floors: prev.floors.map(f => f.floorNo === floorNo ? { ...f, flats: [...f.flats, newFlat] } : f) }));
  };

  // Add (+1) or remove (-1) the last room of one flat while editing a camp.
  const handleChangeFlatRooms = (floorNo, flatCode, delta) => {
    if (!editingCampModal) return;
    const floor = editingCampModal.floors.find(f => f.floorNo === floorNo);
    const flat = floor?.flats.find(f => f.flatCode === flatCode);
    if (!flat) return;
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const prefix = flat.flatCode.split('-').slice(0, 3).join('-');
    let nextRooms = flat.rooms;
    if (delta > 0) {
      if (flat.rooms.length >= 8) { alert('A flat can have at most 8 rooms.'); return; }
      const used = new Set(flat.rooms.map(r => r.roomNo));
      const letter = [...letters].find(l => !used.has(`${prefix}-${l}`));
      const capacity = flat.rooms[0]?.capacity || (flat.roomGrade === 'Non-Manual' ? 2 : 3);
      nextRooms = [...flat.rooms, { roomNo: `${prefix}-${letter}`, capacity, occupants: [] }];
    } else {
      if (flat.rooms.length <= 1) { alert('A flat needs at least one room.'); return; }
      const last = flat.rooms[flat.rooms.length - 1];
      if (last.occupants && last.occupants.length > 0) { alert(`Cannot remove Room ${last.roomNo} because it has active occupants. Please relocate them first.`); return; }
      nextRooms = flat.rooms.slice(0, -1);
    }
    setEditingCampModal(prev => ({ ...prev, floors: prev.floors.map(f => f.floorNo === floorNo ? { ...f, flats: f.flats.map(ft => ft.flatCode === flatCode ? { ...ft, rooms: nextRooms } : ft) } : f) }));
  };

  const handleRemoveFlatFromFloor = (floorNo) => {
    if (!editingCampModal) return;
    const targetFloor = editingCampModal.floors.find(f => f.floorNo === floorNo);
    if (!targetFloor || targetFloor.flats.length <= 1) return;
    const lastFlat = targetFloor.flats[targetFloor.flats.length - 1];
    let hasOccupants = false;
    lastFlat.rooms.forEach(rm => { if (rm.occupants && rm.occupants.length > 0) hasOccupants = true; });
    if (hasOccupants) { alert(`Cannot remove Flat ${lastFlat.flatCode} because it has active occupants.`); return; }
    setEditingCampModal(prev => ({ ...prev, floors: prev.floors.map(f => f.floorNo === floorNo ? { ...f, flats: f.flats.slice(0, -1) } : f) }));
  };

  const handleSaveCampEdits = async (e) => {
    e.preventDefault();
    if (!editingCampModal) return;
    try {
      setIsSyncing(true);
      await apiFetch(`camps/${editingCampModal.campNo}`, 'PUT', editingCampModal);
      setEditingCampModal(null);
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleFlatGradeChange = async (campId, floorNo, flatCode, newGrade) => {
    const newCapacity = newGrade === 'Non-Manual' ? 2 : 3;
    const targetCamp = camps.find(c => c.id === campId);
    const targetFloor = targetCamp?.floors.find(f => f.floorNo === floorNo);
    const targetFlat = targetFloor?.flats.find(f => f.flatCode === flatCode);
    if (!targetFlat) return;

    const overCapacityRoom = targetFlat.rooms.find(r => r.occupants.length > newCapacity);
    if (overCapacityRoom) {
      alert(`Capacity Conflict: Room ${overCapacityRoom.roomNo} currently has ${overCapacityRoom.occupants.length} occupants. You cannot switch to ${newGrade} (${newCapacity} beds/room) until excess occupants are relocated.`);
      return;
    }

    const gradeSuffix = newGrade === 'Non-Manual' ? 'NM' : 'M';
    const flatParts = flatCode.split('-');
    flatParts[flatParts.length - 1] = gradeSuffix;
    const newFlatCode = flatParts.join('-');

    const newCampObj = {
      ...targetCamp,
      floors: targetCamp.floors.map(floor => {
        if (floor.floorNo !== floorNo) return floor;
        return {
          ...floor,
          flats: floor.flats.map(flat => {
            if (flat.flatCode !== flatCode) return flat;
            return {
              ...flat, flatCode: newFlatCode, roomGrade: newGrade, rooms: flat.rooms.map(room => ({ ...room, capacity: newCapacity }))
            };
          })
        };
      })
    };
    try {
      setIsSyncing(true);
      await apiFetch(`camps/${targetCamp.campNo}`, 'PUT', newCampObj);
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleAddDivision = (e) => {
    e.preventDefault();
    const cleanDiv = newDivisionInput.trim().toUpperCase();
    if (!cleanDiv) return;
    if (divisions.includes(cleanDiv)) { alert(`Division "${cleanDiv}" already exists.`); return; }
    setDivisions([...divisions, cleanDiv]);
    setNewDivisionInput('');
  };

  const handleRemoveDivision = (divToRemove) => {
    const inUseCostCenter = costCenters.some(c => c.division === divToRemove);
    const inUseOccupant = occupants.some(o => o.division === divToRemove && !o.employeeStatus.startsWith('RTD'));
    if (inUseCostCenter || inUseOccupant) {
      alert(`Cannot remove Division "${divToRemove}" because it is currently assigned to active cost centers or occupants.`); return;
    }
    if (confirm(`Remove division "${divToRemove}"?`)) { setDivisions(prev => prev.filter(d => d !== divToRemove)); }
  };

  const handleExcelFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setExcelImportFileName(file.name);
    const reader = new FileReader();

    reader.onload = async (evt) => {
      try {
        const buffer = evt.target.result;
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buffer);
        const ws = wb.worksheets[0];

        if (!ws) { alert('Spreadsheet is empty or could not be read.'); return; }

        const headers = [];
        ws.getRow(1).eachCell((cell, colNumber) => { headers[colNumber] = String(cell.value || '').trim(); });

        const rawJson = [];
        ws.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
          const rowData = {};
          row.eachCell((cell, colNumber) => {
            let val = cell.value;
            if (val instanceof Date) { val = val.toISOString().split('T')[0]; } 
            else if (val && val.text) { val = val.text; } 
            else if (val && val.result !== undefined) { val = val.result; }
            rowData[headers[colNumber]] = String(val || '').trim();
          });
          if (Object.keys(rowData).length > 0) rawJson.push(rowData);
        });

        const seenIdsInFile = new Set();
        const parsedRows = rawJson.map((row, idx) => {
          const keys = Object.keys(row);
          const getVal = (candidates) => {
            for (const c of candidates) {
              const matchedKey = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === c.toLowerCase().replace(/[^a-z0-9]/g, ''));
              if (matchedKey && row[matchedKey] !== undefined) return String(row[matchedKey]).trim();
            }
            return '';
          };

          const empId = getVal(['Employee ID', 'Emp ID', 'ID', 'Staff ID', 'EmpID', 'Badge']);
          const empName = getVal(['Employee Name', 'Name', 'Full Name', 'Staff Name']);
          const civilId = getVal(['Kuwait Civil ID', 'Civil ID', 'CivilID', 'QID']);
          const passportNo = getVal(['Passport Number', 'Passport No', 'Passport', 'PP No']);
          const nationality = getVal(['Nationality', 'Country', 'Nation']) || 'India';
          const mobileNo = getVal(['Mobile Number', 'Mobile', 'Phone', 'Tel', 'Contact']) || '+965 ';
          const title = getVal(['Job Title', 'Title', 'Designation', 'Position']) || 'Worker';
          const productiveType = getVal(['Employee Productive Type', 'Productive Type', 'Productivity Type', 'Productivity', 'Type', 'Emp Type']) || 'Direct Employee (DE)';
          const campNo = getVal(['Camp No', 'Camp', 'Building', 'Camp Code']) || 'UNASSIGNED';
          const flatCode = getVal(['Flat Code', 'Flat', 'Flat No']) || '';
          const roomNo = getVal(['Room No', 'Room', 'Room Number']) || 'PENDING';
          const roomGrade = getVal(['Room Grade', 'Grade', 'Category']) || 'Manual';
          const division = getVal(['Division', 'Dept', 'Department']) || 'IDS';
          const costCenter = getVal(['Project Cost Center', 'Cost Center', 'CostCenter', 'CC']) || '1IDS038-KIPIC';
          const entryDate = getVal(['Entry Date', 'Check In Date', 'Start Date']) || todayStr;

          const errors = [];
          if (!empId) errors.push('Missing Employee ID');
          if (!empName) errors.push('Missing Name');

          const isDuplicate = occupants.some(o => o.employeeId === empId);
          if (isDuplicate) errors.push('Employee ID already exists in system');
          if (seenIdsInFile.has(empId)) errors.push('Duplicate ID inside Excel file');
          if (empId) seenIdsInFile.add(empId);

          return {
            rowIdx: idx + 2, employeeId: empId, employeeName: empName, civilId, passportNo, nationality, mobileNo, title, productiveType, campNo, flatCode, roomNo, roomGrade, division, costCenter, entryDate, emergencyContactName: getVal(['Emergency Contact Name', 'Emergency Contact', 'Emergency Name', 'Kin']) || 'Family Contact', emergencyContactPhone: getVal(['Emergency Contact Phone', 'Emergency Phone', 'Emergency Mobile', 'Kin Phone']) || '+965 ', errors, status: errors.length === 0 ? 'VALID' : 'ERROR'
          };
        });

        const validCount = parsedRows.filter(r => r.status === 'VALID').length;
        const errorCount = parsedRows.filter(r => r.status === 'ERROR').length;
        setExcelParsedRows(parsedRows); setExcelImportStats({ total: parsedRows.length, valid: validCount, errors: errorCount }); setShowExcelImportModal(true);
      } catch (err) { alert(`Failed to parse Excel file: ${err.message}`); }
    };

    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleCommitExcelImport = async () => {
    const validRows = excelParsedRows.filter(r => r.status === 'VALID');
    if (validRows.length === 0) { alert('No valid rows available to import.'); return; }
    try {
      setIsSyncing(true);
      await apiFetch('employees/bulk', 'POST', { occupants: validRows });
      setShowExcelImportModal(false);
      await syncCloudDatabase();
      alert(`Success: Import process completed.`);
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleCreateCostCenter = async (e) => {
    e.preventDefault();
    const cleanCode = newCostCenterForm.code.trim().toUpperCase();
    if (!cleanCode) return;
    if (costCenters.some(c => c.code === cleanCode)) { alert(`Cost Center code "${cleanCode}" already exists.`); return; }

    try {
      setIsSyncing(true);
      await apiFetch('cost-centers', 'POST', newCostCenterForm);
      setNewCostCenterForm({ code: '', name: '', division: divisions[0] || 'IDS' });
      setShowManageCostCentersModal(false);
      await syncCloudDatabase();
      alert(isSuperAdmin ? `Cost center ${cleanCode} created successfully!` : `Cost center request submitted to Approvals & Logs for Super Admin sign-off.`);
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleToggleCostCenterStatus = async (id) => {
    try {
      setIsSyncing(true);
      await apiFetch(`cost-centers/${id}/toggle`, 'PATCH');
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handlePreAddEmployeeSubmit = async (e) => {
    e.preventDefault();
    const empId = preAddForm.employeeId.trim();
    if (occupants.some(o => o.employeeId === empId)) { alert(`Employee ID #${empId} already exists in the system.`); return; }
    try {
      setIsSyncing(true);
      const { photo: newPhoto, ...preAddFields } = preAddForm;
      await apiFetch('employees', 'POST', { ...preAddFields, campNo: 'UNASSIGNED', roomNo: 'PENDING' });
      if (newPhoto) {
        try { await persistEmployeePhoto(empId, newPhoto); }
        catch (photoErr) { alert('Employee saved, but the photo could not be uploaded: ' + photoErr.message); }
      }
      setShowPreAddEmployeeModal(false);
      setPreAddForm({ employeeId: '', employeeName: '', nationality: 'India', title: 'Site Engineer', productiveType: 'Direct Employee (DE)', roomGrade: 'Manual', division: 'IDS', costCenter: '1IDS038-KIPIC', passportNo: '', civilId: '', mobileNo: '+965 ', emergencyContactName: '', emergencyContactPhone: '+965 ', entryDate: todayStr });
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleCheckInEmployeeIdChange = (idVal) => {
    const cleanId = idVal.trim();
    const existing = occupants.find(o => o.employeeId.toLowerCase() === cleanId.toLowerCase());
    if (existing) {
      setCheckInForm(prev => ({
        ...prev, employeeId: existing.employeeId, employeeName: existing.employeeName || prev.employeeName, nationality: existing.nationality || prev.nationality, title: existing.title || prev.title, productiveType: existing.productiveType || prev.productiveType, roomGrade: existing.roomGrade || prev.roomGrade, division: existing.division || prev.division, costCenter: existing.costCenter || prev.costCenter, passportNo: existing.passportNo || prev.passportNo, civilId: existing.civilId || prev.civilId, mobileNo: existing.mobileNo || prev.mobileNo, emergencyContactName: existing.emergencyContactName || prev.emergencyContactName, emergencyContactPhone: existing.emergencyContactPhone || prev.emergencyContactPhone
      }));
    } else { setCheckInForm(prev => ({ ...prev, employeeId: idVal })); }
  };

  const handleSaveEmployeeEdit = async (e) => {
    e.preventDefault();
    if (!editingEmployeeModal) return;
    try {
      setIsSyncing(true);
      const { photo: editedPhoto, ...editFields } = editingEmployeeModal;
      await apiFetch(`employees/${editingEmployeeModal.originalId}`, 'PUT', editFields);
      if (editedPhoto !== undefined) {
        try { await persistEmployeePhoto(editingEmployeeModal.originalId, editedPhoto); }
        catch (photoErr) { alert('Details saved, but the photo could not be updated: ' + photoErr.message); }
      }
      if (viewingEmployeeDossier && viewingEmployeeDossier.employeeId === editingEmployeeModal.originalId) {
        setViewingEmployeeDossier({ ...editingEmployeeModal, employeeId: editingEmployeeModal.employeeId.trim() });
      }
      setEditingEmployeeModal(null);
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleCheckInSubmit = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch('employees', 'POST', { ...checkInForm, campNo: checkInForm.campId, materialsIssued: checkInForm.materials });
      setShowCheckInModal(false);
      setReportPreviewModal({ type: 'issuance', occupant: { ...checkInForm, campNo: checkInForm.campId, employeeStatus: 'On Job' }, arrivalType: checkInForm.arrivalType, docRef: checkInForm.docRef || '150-04', materials: checkInForm.materials });
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleLeaveSubmit = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch(`employees/${showLeaveModal.employeeId}/leave`, 'POST', { ...leaveForm, leftCampDate: leaveForm.stayedInCamp ? null : (leaveForm.leftCampDate || null), stayedInCamp: !!leaveForm.stayedInCamp });
      setShowLeaveModal(null);
      setManageOccupantModal(null);
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleReturnJobSubmit = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch(`employees/${showReturnJobModal.employeeId}/return-job`, 'POST', returnJobForm);
      setShowReturnJobModal(null);
      setManageOccupantModal(null);
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleRtdSubmit = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch(`employees/${showRtdModal.employeeId}/rtd`, 'POST', rtdForm);
      setShowRtdModal(null);
      setManageOccupantModal(null);
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleCostCenterTransferRequest = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch('transfer-requests', 'POST', { ...transferRequestForm, employeeId: showTransferRequestModal.employeeId });
      setShowTransferRequestModal(null);
      setManageOccupantModal(null);
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleReviewTransfer = async (reqId, decision) => {
    try {
      setIsSyncing(true);
      await apiFetch(`transfer-requests/${reqId}/review`, 'PATCH', { decision });
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleOpenRelocateModal = (occ) => {
    const defaultCamp = activeCamps[0] || camps[0];
    const defaultFloor = defaultCamp.floors[0];
    const defaultFlat = defaultFloor.flats[0];
    const defaultRoom = defaultFlat.rooms.find(r => r.occupants.length < r.capacity) || defaultFlat.rooms[0];
    setRelocatingOccupant(occ);
    setRelocationForm({ targetCampId: defaultCamp.id, targetFloorNo: defaultFloor.floorNo, targetFlatCode: defaultFlat.flatCode, targetRoomNo: defaultRoom.roomNo, transferDate: todayStr, docRef: `REL-${occ.employeeId}-${todayStr.slice(5)}`, reason: 'Project Site Reallocation' });
  };

  const handleExecuteRelocation = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch(`employees/${relocatingOccupant.employeeId}/relocate`, 'POST', relocationForm);
      const targetCamp = camps.find(c => c.id === relocationForm.targetCampId);
      if (viewingEmployeeDossier) setViewingEmployeeDossier({ ...relocatingOccupant, campNo: targetCamp.campNo, roomNo: relocationForm.targetRoomNo });
      setRelocatingOccupant(null);
      setReportPreviewModal({ type: 'relocation', record: { employeeId: relocatingOccupant.employeeId, employeeName: relocatingOccupant.employeeName, title: relocatingOccupant.title, fromRoom: `${relocatingOccupant.campNo} (${relocatingOccupant.roomNo})`, toRoom: `${targetCamp.campNo} (${relocationForm.targetRoomNo})`, relocationDate: relocationForm.transferDate, docRef: relocationForm.docRef, reason: relocationForm.reason } });
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleSaveRates = async () => {
    try {
      setIsSyncing(true);
      await apiFetch('billing/rates', 'PUT', { nonManual: Number(rates.nonManual), manual: Number(rates.manual) });
      ratesDirty.current = false;
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleSaveFooter = async () => {
    try {
      setIsSyncing(true);
      await apiFetch('form-settings', 'PUT', footerDraft);
      setFooterDraft(null);
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleAddExtraLine = async (e) => {
    e.preventDefault();
    if (!extraInvoiceModal) return;
    try {
      setIsSyncing(true);
      await apiFetch('billing/extra-lines', 'POST', { billingPeriod, costCenter: extraInvoiceModal.costCenter, category: extraInvoiceCategory, description: extraLineForm.description, quantity: extraLineForm.quantity, unitRateKwd: extraLineForm.unitRateKwd });
      setExtraLineForm({ description: '', quantity: '1', unitRateKwd: '' });
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleDeleteExtraLine = async (id) => {
    if (!confirm('Remove this charge from the invoice?')) return;
    try {
      setIsSyncing(true);
      await apiFetch(`billing/extra-lines/${id}`, 'DELETE');
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch('users', 'POST', { ...newUserForm, permissions: { canManageUsers: newUserForm.role === 'SUPER_ADMIN' || newUserForm.canManageUsers, canAddCamps: newUserForm.role === 'SUPER_ADMIN' || newUserForm.canAddCamps, canDeleteCamps: newUserForm.role === 'SUPER_ADMIN' || newUserForm.canDeleteCamps, canEditOccupants: newUserForm.canEditOccupants, canExportReports: newUserForm.canExportReports, canApproveTransfers: newUserForm.role === 'SUPER_ADMIN' || newUserForm.role === 'AUDITOR' } });
      setShowAddUserModal(false);
      setNewUserForm({ staffId: '', name: '', email: '', password: '', title: '', role: 'CAMP_EDITOR', campScope: 'ALL', canManageUsers: false, canAddCamps: false, canDeleteCamps: true, canEditOccupants: true, canExportReports: true, canApproveTransfers: false });
      await syncCloudDatabase();
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleSaveUserEdit = async (e) => {
    e.preventDefault();
    const f = editUserForm;
    try {
      setIsSyncing(true);
      await apiFetch(`users/${f.id}`, 'PATCH', {
        staffId: f.staffId, name: f.name, email: f.email, title: f.title, role: f.role, campScope: f.campScope, status: f.status,
        permissions: {
          canManageUsers: f.role === 'SUPER_ADMIN' || !!f.permissions?.canManageUsers,
          canAddCamps: f.role === 'SUPER_ADMIN' || !!f.permissions?.canAddCamps,
          canDeleteCamps: f.role === 'SUPER_ADMIN' || !!f.permissions?.canDeleteCamps,
          canEditOccupants: f.role === 'AUDITOR' ? false : (f.permissions?.canEditOccupants !== false),
          canApproveTransfers: f.role === 'SUPER_ADMIN' || f.role === 'AUDITOR' || !!f.permissions?.canApproveTransfers
        }
      });
      setEditUserForm(null);
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleSaveAppSettings = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch('app-settings', 'PUT', settingsDraft);
      setAppSettings({ masterCostCenter: settingsDraft.masterCostCenter.trim(), defaultCampArea: settingsDraft.defaultCampArea.trim() });
      setSettingsDraft(null);
      await syncCloudDatabase();
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleExecutePasswordReset = async (e) => {
    e.preventDefault();
    if (newPasswordValue !== confirmPasswordValue) { alert('Passwords do not match.'); return; }
    try {
      setIsSyncing(true);
      await apiFetch(`users/${targetUserForReset.id}/reset-password`, 'POST', { password: newPasswordValue });
      setResetSuccessMessage(`Password updated successfully.`);
      setTimeout(() => { setShowResetPasswordModal(false); setTargetUserForReset(null); setNewPasswordValue(''); setConfirmPasswordValue(''); setResetSuccessMessage(''); }, 1400);
    } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleSaveMisconduct = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch('misconduct-logs', 'POST', misconductForm);
      setShowMisconductModal(false);
      await syncCloudDatabase();
      try {
        const { exportAccommodationMisconductReport } = await import('./utils/reportGenerators');
        await exportAccommodationMisconductReport({ ...misconductForm, docRef: `DISC-${misconductForm.employeeId}-${Date.now().toString().slice(-4)}` });
        alert('Misconduct recorded and the Accommodation Misconduct Report (.xlsx) was generated.');
      } catch (exportErr) {
        alert('Misconduct recorded, but the Excel slip could not be generated: ' + exportErr.message);
      }
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  const handleSaveMaintenance = async (e) => {
    e.preventDefault();
    try {
      setIsSyncing(true);
      await apiFetch('maintenance-logs', 'POST', maintenanceForm);
      setShowMaintenanceModal(false);
      await syncCloudDatabase();
      alert(`Maintenance issue logged.`);
    } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
  };

  // Auth Screen
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between p-4 sm:p-6 font-sans">
        <div className="w-full pt-4" />
        <div className="w-full max-w-[440px] mx-auto my-auto">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center p-3.5 bg-white border border-slate-200 rounded-2xl shadow-lg mb-3">
              <DhowLogo className="h-10 w-auto" />
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 uppercase">
              Camp Management System
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Dhow Engineering • Cost Center {masterCostCenter}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl p-7 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900 text-center mb-6">Sign In</h2>
            {loginError && (
              <div className="mb-5 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your email or Staff ID</label>
                <input
                  type="text"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@al-dhow.com"
                  className="w-full border border-slate-300 rounded-lg py-2.5 px-3.5 text-sm text-slate-900 focus:ring-2 focus:ring-cyan-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full border border-slate-300 rounded-lg py-2.5 px-3.5 pr-10 text-sm text-slate-900 focus:ring-2 focus:ring-cyan-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Type the characters you see</label>
                <div className="flex items-center gap-2">
                  {captcha.image ? <img src={captcha.image} alt="captcha" width="170" height="56" className="rounded-lg border border-slate-300 select-none" draggable="false" /> : <div className="w-[170px] h-[56px] rounded-lg border border-slate-300 bg-slate-100 text-[11px] text-slate-500 flex items-center justify-center">Loading…</div>}
                  <button type="button" onClick={loadCaptcha} title="Show a new picture" className="text-xs font-semibold text-cyan-700 hover:underline cursor-pointer">New picture</button>
                </div>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  maxLength={8}
                  value={captchaInput}
                  onChange={(e) => setCaptchaInput(e.target.value)}
                  placeholder="e.g. K7M2P"
                  className="mt-2 w-full border border-slate-300 rounded-lg py-2.5 px-3.5 text-sm text-slate-900 uppercase tracking-widest focus:ring-2 focus:ring-cyan-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-cyan-600"
                  />
                  Remember me
                </label>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full mt-2 bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 px-4 rounded-lg shadow-md text-xs tracking-wider uppercase flex items-center justify-center gap-2"
              >
                {loginLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <span>SIGN IN</span>}
              </button>
            </form>
          </div>
        </div>
        <div className="w-full text-center text-xs text-slate-400 pb-2">
          © 2026 Dhow Engineering General Trading & Contracting Co.
        </div>
      </div>
    );
  }

  const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';
  const canAddCamps = currentUser.role === 'SUPER_ADMIN' || currentUser.permissions?.canAddCamps;
  const canApproveTransfers = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'AUDITOR';
  const canEditOccupants = currentUser.role === 'SUPER_ADMIN' || currentUser.permissions?.canEditOccupants;

  const invoicingOtherCostsObj = otherCosts
    .filter(oc => oc.billingPeriod === billingPeriod)
    .reduce((acc, oc) => {
      acc[oc.costCenter] = { amount: oc.otherCostKwd, description: oc.otherCostDescription };
      return acc;
    }, {});

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans antialiased">
      <input
        type="file"
        ref={excelFileInputRef}
        onChange={handleExcelFileUpload}
        accept=".xlsx, .xls, .csv"
        className="hidden"
      />

      {/* Top Header */}
      <header className="bg-[#0f172a] text-white shadow-lg sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="bg-white px-3 py-2 rounded-xl shadow-md shrink-0 flex items-center justify-center">
              <DhowLogo className="h-7 w-auto" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
                  Camp Management System
                </h1>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-indigo-950/90 text-indigo-300 border border-indigo-700/60">
                  Cost Center: {masterCostCenter}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Accommodation Registry • Floor-by-Floor Topology • Engineering vs Manual Roster
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search ID / Name / Mobile..."
                  value={universalSearchQuery}
                  onFocus={() => setIsSearchDropdownOpen(true)}
                  onChange={(e) => {
                    setUniversalSearchQuery(e.target.value);
                    setIsSearchDropdownOpen(true);
                  }}
                  className="w-full bg-slate-800/90 border border-slate-700 text-white placeholder-slate-400 text-xs rounded-xl pl-9 pr-8 py-2 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                {universalSearchQuery && (
                  <button onClick={() => { setUniversalSearchQuery(''); setIsSearchDropdownOpen(false); }} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {isSearchDropdownOpen && universalSearchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden z-50">
                  <div className="p-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 bg-slate-950">
                    Matching Employees ({universalSearchResults.length})
                  </div>
                  <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto">
                    {universalSearchResults.map(occ => (
                      <div
                        key={occ.employeeId}
                        onClick={() => {
                          setViewingEmployeeDossier(occ);
                          setIsSearchDropdownOpen(false);
                          setUniversalSearchQuery('');
                        }}
                        className="p-3 hover:bg-slate-800 cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-cyan-400 font-bold text-xs">#{occ.employeeId}</span>
                            <span className="font-semibold text-white text-xs truncate">{occ.employeeName}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-medium">{occ.productiveType || 'DE'}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {occ.campNo} • Room {occ.roomNo} ({occ.roomGrade}) • {statusLabel(occ.employeeStatus)}
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-cyan-950 text-cyan-300 border border-cyan-800 shrink-0">
                          Open →
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setShowPreAddEmployeeModal(true)}
              className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Add Employee</span>
            </button>

            {canAddCamps && (
              <button
                onClick={openAddCampModal}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Add Building</span>
              </button>
            )}
            <button
              onClick={handleLogout}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* 7 SIMPLIFIED NAVIGATION TABS */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-2 overflow-x-auto border-t border-slate-800/80 pt-2">
          <button
            onClick={() => setActiveTab('map')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
              activeTab === 'map' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>Camp Master</span>
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-cyan-950 text-cyan-300 border border-cyan-800">
              {globalStats.freeBeds} Free
            </span>
          </button>

          <button
            onClick={() => setActiveTab('occupants')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
              activeTab === 'occupants' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <Users className="w-4 h-4 text-slate-400" />
            <span>Occupants</span>
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
              {occupants.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('invoicing')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
              activeTab === 'invoicing' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <Receipt className="w-4 h-4 text-emerald-400" />
            <span>Invoicing</span>
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-950 text-emerald-300 border border-emerald-800">
              {projectInvoicingData.grandTotalKWD.toFixed(0)} KWD
            </span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
              activeTab === 'reports' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-slate-400" />
            <span>Reports</span>
          </button>

          <button
            onClick={() => setActiveTab('approvals')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
              activeTab === 'approvals' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-amber-400" />
            <span>Approvals & Logs</span>
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-950 text-amber-300 border border-amber-800">
              {transferRequests.filter(r => r.status === 'PENDING').length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('activity_logs')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
              activeTab === 'activity_logs' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            <History className="w-4 h-4 text-cyan-400" />
            <span>Activity Log</span>
          </button>

          {isSuperAdmin && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`px-4 py-2.5 text-xs font-bold rounded-t-xl flex items-center gap-2 border-b-2 whitespace-nowrap transition-all ${
                activeTab === 'admin' ? 'bg-slate-800/90 text-white border-cyan-400' : 'text-slate-400 hover:text-slate-200 border-transparent'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Users</span>
            </button>
          )}
        </div>
      </header>

      {/* Sub-Header Status Bar with Preview Triggers */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Logged in as:</span>
            <span className="font-bold text-slate-900">{currentUser.name}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200">
              {currentUser.role}
            </span>
            {syncError && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 ml-2" title={syncError}>
                Sync paused ({syncError}) - retrying
              </span>
            )}
            {isSyncing && (
              <span className="flex items-center gap-1 text-cyan-600 font-bold ml-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Syncing...
              </span>
            )}
            {globalStats.unassignedCount > 0 && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                {globalStats.unassignedCount} Unassigned Staff Ready for Bed
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                setReportPreviewModal({ type: 'summary' });
              }}
              className="text-slate-700 hover:text-cyan-700 font-bold flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 cursor-pointer text-xs"
              title="Preview & Export Camp Summary Status"
            >
              <Eye className="w-3.5 h-3.5 text-cyan-600" />
              <span>Preview Summary Status (T1)</span>
            </button>
            <button
              onClick={async () => {
                setReportPreviewModal({ type: 'daily', camp: activeCamp });
              }}
              className="text-slate-700 hover:text-emerald-700 font-bold flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 cursor-pointer text-xs"
              title="Preview & Export Daily Occupancy Report"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-600" />
              <span>Preview Daily Report (T2)</span>
            </button>
            <button
              onClick={() => setShowManageCostCentersModal(true)}
              className="text-cyan-700 hover:text-cyan-900 font-bold flex items-center gap-1 cursor-pointer ml-1 text-xs"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Cost Centers & Divs</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* 6 Global Telemetry Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Active Camps</span>
              <Building2 className="w-4 h-4 text-cyan-500" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">{globalStats.campsCount}</div>
            <div className="text-[11px] text-slate-400 mt-1">
              {globalStats.totalFlats} Flats • {globalStats.totalRooms} Rooms
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Total Bed Capacity</span>
              <Bed className="w-4 h-4 text-slate-700" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">{globalStats.totalBeds}</div>
            <div className="text-[11px] text-slate-400 mt-1">
              Non-Manual & Manual
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Occupied Spots</span>
              <Users className="w-4 h-4 text-cyan-600" />
            </div>
            <div className="text-2xl font-black text-cyan-600 mt-1.5">{globalStats.occupiedBeds}</div>
            <div className="text-[11px] text-slate-400 mt-1">
              {globalStats.occupancyPct}% Network Occupancy
            </div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
              <span>Free / Vacant Spots</span>
              <Home className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-700 mt-1.5">{globalStats.freeBeds}</div>
            <div className="text-[11px] text-emerald-700/80 mt-1">
              Ready for check-in
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Physically On Job</span>
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">{globalStats.onJobCount}</div>
            <div className="text-[11px] text-slate-400 mt-1">
              Active on project sites
            </div>
          </div>

          <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-amber-800 font-semibold">
              <span>Currently On Leave</span>
              <Plane className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700 mt-1.5">{globalStats.onLeaveCount}</div>
            <div className="text-[11px] text-amber-700/80 mt-1">
              Beds held during vacation
            </div>
          </div>
        </div>

        {/* TAB 1: CAMP MASTER */}
        {activeTab === 'map' && activeCamp && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 mr-2">
                    SELECT CAMP BUILDING:
                  </span>
                  {activeCamps.map(camp => {
                    let campBeds = 0;
                    let campOcc = 0;
                    let campFlats = 0;
                    camp.floors.forEach(fl => {
                      campFlats += fl.flats.length;
                      fl.flats.forEach(ft => {
                        ft.rooms.forEach(rm => {
                          campBeds += rm.capacity;
                          campOcc += rm.occupants.length;
                        });
                      });
                    });
                    const campFree = campBeds - campOcc;
                    const isSelected = camp.id === activeCamp.id;

                    return (
                      <button
                        key={camp.id}
                        onClick={() => { setSelectedCampId(camp.id); setSelectedFloorNo(1); }}
                        className={`text-left px-4 py-2.5 rounded-xl border transition-all cursor-pointer ${
                          isSelected ? 'bg-slate-900 text-white border-slate-900 shadow-md' : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold">
                          {camp.campNo} <span className={isSelected ? 'text-cyan-300' : 'text-slate-500'}>• {camp.campArea}</span>
                        </div>
                        <div className={`text-[11px] mt-0.5 ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                          {camp.floors.length} Floors • {campFlats} Flats •{' '}
                          <span className={isSelected ? 'text-emerald-400 font-bold' : 'text-emerald-600 font-bold'}>
                            {campFree} Free
                          </span> / {campBeds} Beds
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  {canAddCamps && (
                    <button
                      onClick={() => setEditingCampModal({ ...activeCamp })}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 border border-slate-200 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4 text-slate-600" />
                      <span>Edit {activeCamp.campNo}</span>
                    </button>
                  )}
                  {canAddCamps && (
                    <button
                      onClick={openAddCampModal}
                      className="px-3.5 py-2.5 rounded-xl border-2 border-dashed border-emerald-400 text-emerald-700 hover:bg-emerald-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>+ Add Building</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Floor Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {activeCamp.floors.map(floor => {
                let flBeds = 0;
                let flOcc = 0;
                let nmCount = 0;
                let mCount = 0;

                floor.flats.forEach(ft => {
                  if (ft.roomGrade === 'Non-Manual') nmCount += 1;
                  else mCount += 1;
                  ft.rooms.forEach(rm => {
                    flBeds += rm.capacity;
                    flOcc += rm.occupants.length;
                  });
                });

                const flFree = flBeds - flOcc;
                const flPct = flBeds > 0 ? Math.round((flOcc / flBeds) * 100) : 0;
                const isSelected = floor.floorNo === activeFloor?.floorNo;

                return (
                  <div
                    key={floor.floorNo}
                    onClick={() => setSelectedFloorNo(floor.floorNo)}
                    className={`bg-white rounded-2xl p-4 cursor-pointer transition-all border-2 ${
                      isSelected ? 'border-cyan-600 shadow-md' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="bg-slate-900 text-white text-xs font-bold px-2.5 py-1 rounded-lg">
                          Floor {floor.floorNo}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {floor.flats.length} Flats ({nmCount} NM • {mCount} M)
                        </span>
                      </div>
                      <span className="text-xs font-bold text-emerald-600">{flFree} Free</span>
                    </div>

                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                      <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${flPct}%` }} />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
                      <span>Occupied: {flOcc} / {flBeds}</span>
                      <span>{flPct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Flats & Rooms Grid */}
            {activeFloor && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {activeFloor.flats.map(flat => {
                  let flatCap = 0;
                  let flatOcc = 0;
                  flat.rooms.forEach(r => {
                    flatCap += r.capacity;
                    flatOcc += r.occupants.length;
                  });

                  return (
                    <div key={flat.flatCode} className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col">
                      <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-black tracking-tight">Flat {flat.flatCode}</div>
                          <div className="text-[11px] text-slate-400">
                            Floor {activeFloor.floorNo} • Flat #{flat.flatNo}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={flat.roomGrade}
                            onChange={(e) => handleFlatGradeChange(activeCamp.id, activeFloor.floorNo, flat.flatCode, e.target.value)}
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer focus:outline-none ${
                              flat.roomGrade === 'Non-Manual'
                                ? 'bg-cyan-950 text-cyan-300 border-cyan-700'
                                : 'bg-amber-950 text-amber-300 border-amber-700'
                            }`}
                          >
                            <option value="Non-Manual">Non-Manual (2/rm)</option>
                            <option value="Manual">Manual (3/rm)</option>
                          </select>

                          <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-800 text-emerald-400 border border-slate-700">
                            {flatOcc}/{flatCap}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 space-y-4 flex-1 bg-slate-50/40">
                        {flat.rooms.map(room => {
                          const occCount = room.occupants.length;
                          return (
                            <div key={room.roomNo} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5 shadow-2xs">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-bold text-slate-800">
                                  Room {room.roomNo} <span className="text-slate-400 font-normal">({flat.roomGrade} • Max {room.capacity})</span>
                                </div>
                                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                                  occCount === room.capacity ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}>
                                  {occCount}/{room.capacity} Occupied
                                </span>
                              </div>

                              <div className="space-y-2">
                                {Array.from({ length: room.capacity }).map((_, idx) => {
                                  const empId = room.occupants[idx];
                                  const occ = occupants.find(o => o.employeeId === empId);

                                  if (occ) {
                                    const isOnLeave = occ.employeeStatus === 'On Leave';
                                    return (
                                      <div
                                        key={empId}
                                        className={`p-3 rounded-xl border transition-all ${
                                          isOnLeave ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50/80 border-slate-200/90'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="bg-slate-900 text-white text-[11px] font-mono font-bold px-2 py-0.5 rounded">
                                              #{occ.employeeId}
                                            </span>
                                            <span className="text-xs font-bold text-slate-900 truncate">{occ.employeeName}</span>
                                          </div>
                                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                            isOnLeave ? 'bg-amber-200 text-amber-900' : 'bg-cyan-50 text-cyan-700 border border-cyan-200'
                                          }`}>
                                            {isOnLeave ? '✈ On Leave' : 'On Job'}
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between mt-1.5 text-[11px]">
                                          <span className="text-slate-500 truncate">
                                            {occ.roomGrade} • <strong className="text-slate-700">{occ.nationality}</strong> • {occ.division}
                                          </span>
                                          <div className="flex items-center gap-2 shrink-0 ml-2">
                                            {canEditOccupants && (
                                              <button
                                                onClick={() => setEditingEmployeeModal({ ...occ, originalId: occ.employeeId })}
                                                className="text-emerald-700 hover:underline font-bold cursor-pointer"
                                              >
                                                Edit
                                              </button>
                                            )}
                                            <button
                                              onClick={() => setViewingEmployeeDossier(occ)}
                                              className="text-cyan-600 hover:text-cyan-800 font-semibold cursor-pointer"
                                            >
                                              Dossier
                                            </button>
                                            {canEditOccupants && (
                                              <button
                                                onClick={() => setManageOccupantModal(occ)}
                                                className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                                              >
                                                Manage
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  }

                                  return (
                                    <button
                                      key={`free-${idx}`}
                                      onClick={() => {
                                        setCheckInForm(prev => ({
                                          ...prev,
                                          campId: activeCamp.id,
                                          floorNo: activeFloor.floorNo,
                                          flatCode: flat.flatCode,
                                          roomNo: room.roomNo,
                                          roomGrade: flat.roomGrade,
                                          employeeId: '',
                                          employeeName: '',
                                          docRef: '150-04'
                                        }));
                                        setShowCheckInModal(true);
                                      }}
                                      className="w-full py-2.5 px-3.5 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/30 hover:bg-emerald-50 text-emerald-700 flex items-center justify-between text-xs font-semibold cursor-pointer"
                                    >
                                      <span>+ Free Spot #{idx + 1} ({flat.roomGrade})</span>
                                      <span className="underline decoration-emerald-500/60 font-bold">Assign Employee</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: OCCUPANTS DIRECTORY */}
        {activeTab === 'occupants' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 p-4 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  placeholder="Search ID, Name, Nationality, Room..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl py-2 pl-10 pr-4 text-xs text-slate-900 focus:ring-2 focus:ring-cyan-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <select
                  value={productiveTypeFilter}
                  onChange={(e) => setProductiveTypeFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl px-3 py-2"
                >
                  <option value="ALL">All Productive Types</option>
                  <option value="Direct Employee (DE)">Direct Employee (DE)</option>
                  <option value="Manpower Supply (MPS)">Manpower Supply (MPS)</option>
                  <option value="Shutdown">Shutdown</option>
                  <option value="Others">Others</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl px-3 py-2"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Unassigned">Unassigned (Pending Bed)</option>
                  <option value="On Job">On Job</option>
                  <option value="On Leave">On Leave</option>
                  <option value="RTD - Resigned">RTD - Resigned</option>
                  <option value="RTD - Terminated">RTD - Terminated</option>
                  <option value="RTD - Others">Left Camp (Others)</option>
                </select>

                <select
                  value={divisionFilter}
                  onChange={(e) => setDivisionFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl px-3 py-2"
                >
                  <option value="ALL">All Divisions</option>
                  {divisions.map(d => <option key={d} value={d}>{d}</option>)}
                </select>

                <button
                  onClick={async () => {
                    const { exportImportTemplate } = await import('./utils/reportGenerators');
                    exportImportTemplate();
                  }}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                  title="Download blank Excel template with correct columns"
                >
                  <Download className="w-4 h-4 text-cyan-400" />
                  <span>Download Template</span>
                </button>

                <button
                  onClick={() => setShowPreAddEmployeeModal(true)}
                  className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>+ Add Employee</span>
                </button>

                <button
                  onClick={() => excelFileInputRef.current?.click()}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <FileUp className="w-4 h-4" />
                  <span>Import Excel</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800">
                <span>Showing {filteredOccupants.length} of {occupants.length} Employees</span>
                <span className="text-cyan-700 font-mono">Master Occupants Directory</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-100 text-slate-600 font-mono text-[10px] uppercase border-b">
                    <tr>
                      <th className="p-3">ID</th>
                      <th className="p-3">Employee Name</th>
                      <th className="p-3">Productive Type</th>
                      <th className="p-3">Manual / Non-Manual</th>
                      <th className="p-3">Nationality</th>
                      <th className="p-3">Mobile No</th>
                      <th className="p-3">Emergency Contact</th>
                      <th className="p-3">Division / CC</th>
                      <th className="p-3">Camp & Room</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Quick Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredOccupants.map(occ => (
                      <tr key={occ.employeeId} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-cyan-600">
                          <button onClick={() => setViewingEmployeeDossier(occ)} className="hover:underline">
                            #{occ.employeeId}
                          </button>
                        </td>
                        <td className="p-3 font-semibold text-slate-900">
                          <button onClick={() => setViewingEmployeeDossier(occ)} className="hover:text-cyan-700">
                            {occ.employeeName}
                          </button>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold">
                            {occ.productiveType || 'Direct Employee (DE)'}
                          </span>
                        </td>
                        <td className="p-3 font-bold text-[10px]">
                          <span className={`px-2 py-0.5 rounded ${occ.roomGrade === 'Non-Manual' ? 'bg-cyan-50 text-cyan-700' : 'bg-amber-50 text-amber-800'}`}>
                            {occ.roomGrade}
                          </span>
                        </td>
                        <td className="p-3">{occ.nationality}</td>
                        <td className="p-3 font-mono text-cyan-700 font-semibold">{occ.mobileNo || 'N/A'}</td>
                        <td className="p-3 text-[11px]">
                          {(occ.emergencyContactName || occ.emergencyContactPhone) ? (
                            <>
                              <div className="font-semibold text-slate-800">{occ.emergencyContactName || '-'}</div>
                              <div className="font-mono text-slate-500">{occ.emergencyContactPhone || '-'}</div>
                            </>
                          ) : <span className="text-slate-400">N/A</span>}
                        </td>
                        <td className="p-3 font-mono text-slate-600">{occ.division} ({occ.costCenter})</td>
                        <td className="p-3 font-mono font-bold">
                          {occ.employeeStatus === 'Unassigned' ? (
                            <span className="text-blue-600">Unassigned</span>
                          ) : (
                            `${occ.campNo} (${occ.roomNo})`
                          )}
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            occ.employeeStatus === 'On Job' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            occ.employeeStatus === 'Unassigned' ? 'bg-blue-100 text-blue-800' :
                            occ.employeeStatus === 'On Leave' ? 'bg-amber-100 text-amber-800' : 'bg-rose-50 text-rose-700'
                          }`}>
                            {statusLabel(occ.employeeStatus)}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEditOccupants && (
                              <button
                                onClick={() => setEditingEmployeeModal({ ...occ, originalId: occ.employeeId })}
                                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              onClick={() => setReportPreviewModal({
                                type: 'issuance',
                                occupant: occ,
                                arrivalType: occ.arrivalType || 'Local Residency Transfer',
                                docRef: occ.afrEntryRef || '150-04',
                                materials: occ.materialsIssued || { mattress: true, pillow: true, bedsheet: true, blanket: true }
                              })}
                              className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                              title="Material Issuance Form (Doc. Ref: 150-04)"
                            >
                              Issuance (150-04)
                            </button>
                            <button
                              onClick={() => setViewingEmployeeDossier(occ)}
                              className="px-2 py-1 rounded bg-cyan-50 hover:bg-cyan-100 text-cyan-800 font-bold text-[11px] cursor-pointer"
                            >
                              Dossier
                            </button>
                            {canEditOccupants && (
                              <button
                                onClick={() => setManageOccupantModal(occ)}
                                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                              >
                                Manage
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: INVOICING */}
        {activeTab === 'invoicing' && (
          <InvoicingTab
            masterCostCenter={masterCostCenter}
            billingPeriod={billingPeriod}
            setBillingPeriod={setBillingPeriod}
            rates={rates}
            setRates={(r) => { ratesDirty.current = true; setRates(r); }}
            savedRates={savedRates}
            canEditAmounts={isSuperAdmin}
            onSaveRates={handleSaveRates}
            otherCosts={invoicingOtherCostsObj}
            onUpdateOtherCost={async (cc, amt, desc) => {
              try {
                setIsSyncing(true);
                await apiFetch('billing/others', 'PUT', { billingPeriod, costCenter: cc, amount: amt, description: desc });
                await syncCloudDatabase();
              } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
            }}
            projectInvoicingData={projectInvoicingData}
            setShowManageCostCentersModal={setShowManageCostCentersModal}
            setSelectedInvoiceModal={setSelectedInvoiceModal}
            extraInvoiceLines={extraInvoiceLines}
            onOpenExtraInvoices={(item) => { setExtraInvoiceCategory('Transport'); setExtraInvoiceModal(item); }}
            handleExportInvoicingCSV={() => alert('Billing CSV Exported')}
          />
        )}

        {/* TAB 4: REPORTS */}
        {activeTab === 'reports' && (
          <ReportsTab
            camps={camps}
            occupants={occupants}
            leaveLogs={leaveLogs}
            rtdLogs={rtdLogs}
            maintenanceLogs={maintenanceLogs}
            misconductLogs={misconductLogs}
            projectInvoicingData={projectInvoicingData}
            activeCamp={activeCamp}
          />
        )}

        {/* TAB 5: ACTIVITY LOG */}
        {activeTab === 'activity_logs' && (
          <ActivityLogTab
            activityLogs={activityLogs}
            onClearLogs={() => setActivityLogs([])}
            isSuperAdmin={isSuperAdmin}
          />
        )}

        {/* TAB 6: APPROVALS & LOGS */}
        {activeTab === 'approvals' && (
          <ApprovalsAndTablesTab
            transferRequests={transferRequests}
            onReviewTransferRequest={handleReviewTransfer}
            canApproveTransfers={canApproveTransfers}
            leaveLogs={leaveLogs}
            rtdLogs={rtdLogs}
            costCenters={costCenters}
            occupants={occupants}
            maintenanceLogs={maintenanceLogs}
            misconductLogs={misconductLogs}
            onExportMisconductLog={async () => {
              const { exportMisconductLog } = await import('./utils/reportGenerators');
              exportMisconductLog(misconductLogs);
            }}
            onExportMaintenanceLog={async () => {
              const { exportMaintenanceLog } = await import('./utils/reportGenerators');
              exportMaintenanceLog(maintenanceLogs);
            }}
            onDownloadSQLSchema={() => alert('PostgreSQL schema downloaded')}
          />
        )}

        {/* TAB 7: USERS (RBAC) */}
        {activeTab === 'admin' && isSuperAdmin && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-cyan-600" />
                  System Users & Access Control
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage user accounts, roles, camp scopes, or reset passwords.
                </p>
              </div>
              <button
                onClick={() => setShowAddUserModal(true)}
                className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Add User
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">System Settings</h3>
                  <p className="text-slate-500 mt-0.5">Master cost centre: <strong className="font-mono text-slate-800">{masterCostCenter}</strong> &nbsp;•&nbsp; Default area for new camps: <strong className="text-slate-800">{appSettings.defaultCampArea || 'not set'}</strong></p>
                </div>
                {isSuperAdmin && !settingsDraft && (
                  <button onClick={() => setSettingsDraft({ masterCostCenter, defaultCampArea: appSettings.defaultCampArea || '' })} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold cursor-pointer">Edit</button>
                )}
              </div>
              {settingsDraft && (
                <form onSubmit={handleSaveAppSettings} className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <label className="block"><span className="font-semibold text-slate-600">Master cost centre (credited on invoices)</span>
                    <input required value={settingsDraft.masterCostCenter} onChange={e => setSettingsDraft({ ...settingsDraft, masterCostCenter: e.target.value })} className="w-full border rounded-lg px-2 py-1.5 mt-1" />
                  </label>
                  <label className="block"><span className="font-semibold text-slate-600">Default camp area (pre-filled for new camps)</span>
                    <input value={settingsDraft.defaultCampArea} onChange={e => setSettingsDraft({ ...settingsDraft, defaultCampArea: e.target.value })} className="w-full border rounded-lg px-2 py-1.5 mt-1" />
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" className="px-3 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg font-bold cursor-pointer">Save</button>
                    <button type="button" onClick={() => setSettingsDraft(null)} className="px-3 py-2 border rounded-lg font-semibold cursor-pointer">Cancel</button>
                  </div>
                </form>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-100 text-slate-600 uppercase font-mono text-[10px] border-b">
                    <tr>
                      <th className="py-3.5 px-4">Staff ID</th>
                      <th className="py-3.5 px-4">Name</th>
                      <th className="py-3.5 px-4">Email</th>
                      <th className="py-3.5 px-4">Role</th>
                      <th className="py-3.5 px-4">Camp Scope</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {users.map(u => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="py-3.5 px-4 font-mono font-bold text-cyan-600">{u.staffId}</td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{u.name}</td>
                        <td className="py-3.5 px-4 text-slate-600">{u.email}</td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold">{u.campScope}</td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => setEditUserForm({ id: u.id, staffId: u.staffId, name: u.name, email: u.email, title: u.title || '', role: u.role, campScope: u.campScope || 'ALL', status: u.status || 'Active', permissions: u.permissions || {} })}
                            className="mr-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            onClick={() => { setTargetUserForReset(u); setShowResetPasswordModal(true); }}
                            className="px-2.5 py-1.5 bg-cyan-50 hover:bg-cyan-100 text-cyan-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Reset Password
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL: PRE-REGISTER EMPLOYEE                                        */}
      {/* =================================================================== */}
      {showPreAddEmployeeModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-cyan-600" /> Add Employee to Master Directory
              </h3>
              <button onClick={() => setShowPreAddEmployeeModal(false)} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-slate-500">
              Pre-register an employee in the system. When you assign them a bed in Camp Master later, entering their Employee ID will auto-fill all these details.
            </p>

            <form onSubmit={handlePreAddEmployeeSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Employee ID *</label>
                  <input type="text" required placeholder="e.g. 6425" value={preAddForm.employeeId} onChange={e => setPreAddForm({ ...preAddForm, employeeId: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Full Name *</label>
                  <input type="text" required placeholder="Full Name" value={preAddForm.employeeName} onChange={e => setPreAddForm({ ...preAddForm, employeeName: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Employee Productive Type</label>
                  <select value={preAddForm.productiveType} onChange={e => setPreAddForm({ ...preAddForm, productiveType: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold bg-white">
                    <option value="Direct Employee (DE)">Direct Employee (DE)</option>
                    <option value="Manpower Supply (MPS)">Manpower Supply (MPS)</option>
                    <option value="Shutdown">Shutdown</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Manual / Non-Manual Category</label>
                  <select value={preAddForm.roomGrade} onChange={e => setPreAddForm({ ...preAddForm, roomGrade: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold text-cyan-700 bg-white">
                    <option value="Manual">Manual</option>
                    <option value="Non-Manual">Non-Manual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Nationality</label>
                  <input type="text" required value={preAddForm.nationality} onChange={e => setPreAddForm({ ...preAddForm, nationality: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Mobile Number</label>
                  <input type="text" required value={preAddForm.mobileNo} onChange={e => setPreAddForm({ ...preAddForm, mobileNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Passport Number</label>
                  <input type="text" value={preAddForm.passportNo} onChange={e => setPreAddForm({ ...preAddForm, passportNo: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kuwait Civil ID</label>
                  <input type="text" value={preAddForm.civilId} onChange={e => setPreAddForm({ ...preAddForm, civilId: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Designation</label>
                  <input type="text" value={preAddForm.title} onChange={e => setPreAddForm({ ...preAddForm, title: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cost Center</label>
                  <select
                    value={preAddForm.costCenter}
                    onChange={e => {
                      const c = costCenters.find(cc => cc.code === e.target.value);
                      setPreAddForm({ ...preAddForm, costCenter: e.target.value, division: c ? c.division : preAddForm.division });
                    }}
                    className="w-full border rounded-xl px-2 py-2 font-mono font-bold"
                  >
                    {costCenters.filter(c => c.status === 'Active').map(cc => (
                      <option key={cc.id} value={cc.code}>{cc.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Division</label>
                  <select value={preAddForm.division} onChange={e => setPreAddForm({ ...preAddForm, division: e.target.value })} className="w-full border rounded-xl px-2 py-2 font-bold">
                    {divisions.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Emergency Contact Name</label>
                  <input type="text" value={preAddForm.emergencyContactName || ''} onChange={e => setPreAddForm({ ...preAddForm, emergencyContactName: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Emergency Contact Phone</label>
                  <input type="text" value={preAddForm.emergencyContactPhone || ''} onChange={e => setPreAddForm({ ...preAddForm, emergencyContactPhone: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <PhotoPicker value={preAddForm.photo === undefined ? null : preAddForm.photo} onChange={v => setPreAddForm({ ...preAddForm, photo: v })} />

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowPreAddEmployeeModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold cursor-pointer">Save Employee to Directory</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: EDIT EMPLOYEE DETAILS                                        */}
      {/* =================================================================== */}
      {editingEmployeeModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[70] flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-cyan-600" /> Edit Employee Details (#{editingEmployeeModal.originalId})
              </h3>
              <button type="button" onClick={() => setEditingEmployeeModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleSaveEmployeeEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Employee ID</label>
                  <input type="text" required value={editingEmployeeModal.employeeId} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, employeeId: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono font-bold" disabled />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Full Name</label>
                  <input type="text" required value={editingEmployeeModal.employeeName} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, employeeName: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Productive Type</label>
                  <select value={editingEmployeeModal.productiveType || 'Direct Employee (DE)'} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, productiveType: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold">
                    <option value="Direct Employee (DE)">Direct Employee (DE)</option>
                    <option value="Manpower Supply (MPS)">Manpower Supply (MPS)</option>
                    <option value="Shutdown">Shutdown</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Manual / Non-Manual Grade</label>
                  <select value={editingEmployeeModal.roomGrade || 'Manual'} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, roomGrade: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold text-cyan-700">
                    <option value="Manual">Manual</option>
                    <option value="Non-Manual">Non-Manual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Nationality</label>
                  <input type="text" value={editingEmployeeModal.nationality} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, nationality: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Mobile Number</label>
                  <input type="text" value={editingEmployeeModal.mobileNo} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, mobileNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Passport Number</label>
                  <input type="text" value={editingEmployeeModal.passportNo} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, passportNo: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kuwait Civil ID</label>
                  <input type="text" value={editingEmployeeModal.civilId} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, civilId: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Job Title</label>
                  <input type="text" value={editingEmployeeModal.title} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, title: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cost Center</label>
                  <select value={editingEmployeeModal.costCenter} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, costCenter: e.target.value })} className="w-full border rounded-xl px-2 py-2 font-mono font-bold">
                    {costCenters.map(cc => <option key={cc.id} value={cc.code}>{cc.code}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Division</label>
                  <select value={editingEmployeeModal.division} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, division: e.target.value })} className="w-full border rounded-xl px-2 py-2 font-bold">
                    {divisions.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Emergency Contact Name</label>
                  <input type="text" value={editingEmployeeModal.emergencyContactName || ''} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, emergencyContactName: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Emergency Contact Phone</label>
                  <input type="text" value={editingEmployeeModal.emergencyContactPhone || ''} onChange={e => setEditingEmployeeModal({ ...editingEmployeeModal, emergencyContactPhone: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <PhotoPicker employeeId={editingEmployeeModal.originalId} value={editingEmployeeModal.photo} onChange={v => setEditingEmployeeModal({ ...editingEmployeeModal, photo: v })} />

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setEditingEmployeeModal(null)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold cursor-pointer">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* CHECK-IN MODAL                                                      */}
      {/* =================================================================== */}
      {showCheckInModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl text-xs max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-cyan-600" /> Assign Employee to Bed & Issue Materials
              </h3>
              <button onClick={() => setShowCheckInModal(false)} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-3 bg-cyan-50 border border-cyan-200 rounded-xl flex items-center justify-between">
              <span>Target Bed: <strong>Room {checkInForm.roomNo}</strong> (Flat {checkInForm.flatCode})</span>
              <span className="font-bold text-cyan-800">{checkInForm.roomGrade} Room</span>
            </div>

            <form onSubmit={handleCheckInSubmit} className="space-y-3">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2">
                <label className="block font-bold text-blue-900">
                  Enter Employee ID (Auto-fills details if pre-registered in Occupants):
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <input
                      type="text"
                      list="registered-employees-list"
                      required
                      placeholder="Type ID (e.g. 6410)..."
                      value={checkInForm.employeeId}
                      onChange={e => handleCheckInEmployeeIdChange(e.target.value)}
                      className="w-full bg-white border border-blue-300 rounded-xl px-3 py-2 font-mono font-bold text-slate-900"
                    />
                    <datalist id="registered-employees-list">
                      {occupants.map(o => (
                        <option key={o.employeeId} value={o.employeeId}>
                          {o.employeeName} ({statusLabel(o.employeeStatus)})
                        </option>
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <input
                      type="text"
                      required
                      placeholder="Employee Full Name"
                      value={checkInForm.employeeName}
                      onChange={e => setCheckInForm({ ...checkInForm, employeeName: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Employee Productive Type</label>
                  <select
                    value={checkInForm.productiveType}
                    onChange={e => setCheckInForm({ ...checkInForm, productiveType: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 font-bold text-slate-800 bg-white"
                  >
                    <option value="Direct Employee (DE)">Direct Employee (DE)</option>
                    <option value="Manpower Supply (MPS)">Manpower Supply (MPS)</option>
                    <option value="Shutdown">Shutdown</option>
                    <option value="Others">Others</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Manual / Non-Manual Grade</label>
                  <select
                    value={checkInForm.roomGrade}
                    onChange={e => setCheckInForm({ ...checkInForm, roomGrade: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 font-bold text-cyan-700 bg-white"
                  >
                    <option value="Manual">Manual</option>
                    <option value="Non-Manual">Non-Manual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Arrival / Transfer Type</label>
                  <select
                    value={checkInForm.arrivalType}
                    onChange={e => setCheckInForm({ ...checkInForm, arrivalType: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 font-semibold bg-white"
                  >
                    <option value="Local Residency Transfer">Shifted from Another Camp / Local</option>
                    <option value="Overseas">New Overseas Arrival</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Document Ref # (Shift / AFR Ref)</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 150-04 or TRF-2026-09"
                    value={checkInForm.docRef}
                    onChange={e => setCheckInForm({ ...checkInForm, docRef: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 font-mono font-bold text-cyan-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Entry Date (check-in to this bed)</label>
                  <input
                    type="date"
                    required
                    value={checkInForm.entryDate || ''}
                    onChange={e => setCheckInForm({ ...checkInForm, entryDate: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Nationality</label>
                  <input type="text" required value={checkInForm.nationality} onChange={e => setCheckInForm({ ...checkInForm, nationality: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Mobile Number</label>
                  <input type="tel" required value={checkInForm.mobileNo} onChange={e => setCheckInForm({ ...checkInForm, mobileNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Passport Number</label>
                  <input type="text" required value={checkInForm.passportNo} onChange={e => setCheckInForm({ ...checkInForm, passportNo: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kuwait Civil ID</label>
                  <input type="text" required value={checkInForm.civilId} onChange={e => setCheckInForm({ ...checkInForm, civilId: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Job Title</label>
                  <input type="text" required value={checkInForm.title} onChange={e => setCheckInForm({ ...checkInForm, title: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cost Center</label>
                  <select
                    value={checkInForm.costCenter}
                    onChange={e => {
                      const c = costCenters.find(cc => cc.code === e.target.value);
                      setCheckInForm({ ...checkInForm, costCenter: e.target.value, division: c ? c.division : checkInForm.division });
                    }}
                    className="w-full border rounded-xl px-2 py-2 font-mono font-bold"
                  >
                    {costCenters.filter(c => c.status === 'Active').map(cc => (
                      <option key={cc.id} value={cc.code}>{cc.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Division</label>
                  <select value={checkInForm.division} onChange={e => setCheckInForm({ ...checkInForm, division: e.target.value })} className="w-full border font-bold rounded-xl px-2 py-2">
                    {divisions.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Emergency Contact Name</label>
                  <input type="text" value={checkInForm.emergencyContactName || ''} onChange={e => setCheckInForm({ ...checkInForm, emergencyContactName: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Emergency Contact Phone</label>
                  <input type="text" value={checkInForm.emergencyContactPhone || ''} onChange={e => setCheckInForm({ ...checkInForm, emergencyContactPhone: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
                <div className="font-bold text-emerald-900 flex items-center justify-between">
                  <span>Material Issuance Checklist (Doc. Ref: 150-04)</span>
                  <span className="text-[10px] text-emerald-700">Generates form upon check-in</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {['mattress', 'pillow', 'bedsheet', 'blanket'].map(item => (
                    <label key={item} className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-emerald-200 cursor-pointer font-semibold capitalize">
                      <input
                        type="checkbox"
                        checked={checkInForm.materials[item]}
                        onChange={e => setCheckInForm({
                          ...checkInForm,
                          materials: { ...checkInForm.materials, [item]: e.target.checked }
                        })}
                      />
                      {item}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowCheckInModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold cursor-pointer">
                  Confirm Bed & Preview Material Issuance Form
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* UNIVERSAL DOCUMENT PREVIEW MODAL                                    */}
      {/* =================================================================== */}
      {/* RESTORED: Misconduct & Maintenance modals */}
      {showMisconductModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
          <form onSubmit={handleSaveMisconduct} className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                Accommodation Misconduct Report (Template 5 & 6)
              </h3>
              <button type="button" onClick={() => setShowMisconductModal(false)} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Offender Employee ID</label>
                <input type="text" required value={misconductForm.employeeId} onChange={e => setMisconductForm({ ...misconductForm, employeeId: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono font-bold" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Offender Name</label>
                <input type="text" required value={misconductForm.employeeName} onChange={e => setMisconductForm({ ...misconductForm, employeeName: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Accommodation</label>
                <input type="text" required value={misconductForm.campNo} onChange={e => setMisconductForm({ ...misconductForm, campNo: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Room No</label>
                <input type="text" required value={misconductForm.roomNo} onChange={e => setMisconductForm({ ...misconductForm, roomNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Incident Time</label>
                <input type="text" required value={misconductForm.incidentTime} onChange={e => setMisconductForm({ ...misconductForm, incidentTime: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Location of Offence</label>
              <input type="text" required value={misconductForm.incidentLocation} onChange={e => setMisconductForm({ ...misconductForm, incidentLocation: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
            </div>

            <div>
              <label className="block font-semibold mb-1">Type of Violation</label>
              <input type="text" required value={misconductForm.typeOfViolation} onChange={e => setMisconductForm({ ...misconductForm, typeOfViolation: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold text-rose-700" />
            </div>

            <div>
              <label className="block font-semibold mb-1">Brief Description of Offence</label>
              <textarea rows={3} required value={misconductForm.description} onChange={e => setMisconductForm({ ...misconductForm, description: e.target.value })} className="w-full border rounded-xl p-2.5" placeholder="Detail the violation, witnesses, and facts..." />
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border rounded-xl">
              <div>
                <label className="block font-semibold mb-1 text-slate-700">Witness Name</label>
                <input type="text" value={misconductForm.witnessName} onChange={e => setMisconductForm({ ...misconductForm, witnessName: e.target.value })} className="w-full border bg-white rounded-lg px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700">Witness ID</label>
                <input type="text" value={misconductForm.witnessId} onChange={e => setMisconductForm({ ...misconductForm, witnessId: e.target.value })} className="w-full border bg-white rounded-lg px-2.5 py-1.5 font-mono" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowMisconductModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold cursor-pointer">Record & Export Slip (.xlsx)</button>
            </div>
          </form>
        </div>
      )}

      {/* MAINTENANCE MODAL */}
      {showMaintenanceModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
          <form onSubmit={handleSaveMaintenance} className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Wrench className="w-5 h-5 text-amber-600" />
                Accommodation Maintenance Complaint (Template 7)
              </h3>
              <button type="button" onClick={() => setShowMaintenanceModal(false)} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Date</label>
                <input type="date" required value={maintenanceForm.date} onChange={e => setMaintenanceForm({ ...maintenanceForm, date: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Month</label>
                <input type="text" required value={maintenanceForm.month} onChange={e => setMaintenanceForm({ ...maintenanceForm, month: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Room No</label>
                <input type="text" required value={maintenanceForm.roomNo} onChange={e => setMaintenanceForm({ ...maintenanceForm, roomNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono font-bold" />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Maintenance Issue Details</label>
              <textarea rows={2.5} required value={maintenanceForm.issueDetails} onChange={e => setMaintenanceForm({ ...maintenanceForm, issueDetails: e.target.value })} className="w-full border rounded-xl p-2.5" placeholder="Describe the leak, electrical issue, A/C failure..." />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Reported by Emp ID</label>
                <input type="text" required value={maintenanceForm.reportedByEmpId} onChange={e => setMaintenanceForm({ ...maintenanceForm, reportedByEmpId: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Employee Name</label>
                <input type="text" required value={maintenanceForm.employeeName} onChange={e => setMaintenanceForm({ ...maintenanceForm, employeeName: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select value={maintenanceForm.status} onChange={e => setMaintenanceForm({ ...maintenanceForm, status: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold">
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Material Cost (KWD)</label>
                <input type="text" value={maintenanceForm.replacedMaterialCost} onChange={e => setMaintenanceForm({ ...maintenanceForm, replacedMaterialCost: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Charge to Emp ID#</label>
                <input type="text" value={maintenanceForm.chargeToEmpId} onChange={e => setMaintenanceForm({ ...maintenanceForm, chargeToEmpId: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowMaintenanceModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold cursor-pointer">Save to Maintenance Log</button>
            </div>
          </form>
        </div>
      )}

      {reportPreviewModal && (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-4xl w-full p-6 space-y-4 shadow-2xl text-xs max-h-[92vh] overflow-y-auto flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <FileCheck className="w-6 h-6 text-emerald-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Document Preview & Export
                  </h3>
                  <p className="text-slate-500">
                    Review the official formatted sheet below, then choose Print / Save PDF or Download Excel (.xlsx).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printFormattedElement('modal-preview-print-area', 'Al-Dhow Official Document', reportPreviewModal.type === 'daily' || reportPreviewModal.type === 'issuance' || reportPreviewModal.type === 'relocation')}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print / Save PDF
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const { exportCampOccupancySummary, exportDailyOccupancyReport, exportMaterialIssuanceForm, exportOccupantsRelocationForm } = await import('./utils/reportGenerators');
                    if (reportPreviewModal.type === 'summary') {
                      exportCampOccupancySummary(camps, occupants, leaveLogs, rtdLogs);
                    } else if (reportPreviewModal.type === 'daily') {
                      exportDailyOccupancyReport(reportPreviewModal.camp || activeCamp, occupants);
                    } else if (reportPreviewModal.type === 'issuance') {
                      exportMaterialIssuanceForm(reportPreviewModal.occupant, reportPreviewModal.arrivalType, {
                        docRef: reportPreviewModal.docRef,
                        materials: reportPreviewModal.materials,
                        footer: formSettings
                      });
                    } else if (reportPreviewModal.type === 'relocation') {
                      exportOccupantsRelocationForm(reportPreviewModal.record);
                    }
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Download Excel (.xlsx)
                </button>

                <button
                  type="button"
                  onClick={() => setReportPreviewModal(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div id="modal-preview-print-area" className="border border-slate-300 p-6 bg-white text-black font-sans overflow-x-auto">
              {reportPreviewModal.type === 'issuance' && reportPreviewModal.occupant && (() => {
                const o = reportPreviewModal.occupant;
                const isOverseas = reportPreviewModal.arrivalType === 'Overseas';
                const refText = `${reportPreviewModal.docRef || '150-04'} (${todayStr})`;
                const cell = 'border border-black px-2 py-1.5';
                const head = `${cell} text-center font-bold`;
                return (
                  <div className="text-xs">
                    <div className="border-2 border-black">
                      <div className="flex border-b-2 border-black">
                        <div className="w-32 border-r-2 border-black flex items-center justify-center p-2">
                          <img src={dhowLogoImg} alt="Dhow" className="h-12 w-auto" />
                        </div>
                        <div className="flex-1 flex items-center justify-center p-2">
                          <h2 className="text-base font-bold uppercase text-center">EMPLOYEE NEW ARRIVAL - MATERIAL ISSUANCE FORM</h2>
                        </div>
                        <div className="w-52 border-l-2 border-black p-2 font-mono flex flex-col justify-between">
                          <div><strong>Doc. Ref.:</strong> {reportPreviewModal.docRef || '150-04'}</div>
                          <div><strong>Date:</strong> {todayStr}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 px-3 py-3 font-bold">
                        <span>Employee Details:</span>
                        <span className="flex items-center gap-2">
                          Arrival Type :
                          <span className="ml-2">Overseas</span>
                          <span className="inline-flex w-7 h-6 border-2 border-black items-center justify-center">{isOverseas ? '✓' : ''}</span>
                          <span className="ml-2">Local Residency Transfer</span>
                          <span className="inline-flex w-7 h-6 border-2 border-black items-center justify-center">{!isOverseas ? '✓' : ''}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          Arrival Date :
                          <span className="inline-block min-w-[110px] border-2 border-black px-2 py-1 text-center font-mono">{o.entryDate || todayStr}</span>
                        </span>
                      </div>

                      <div className="px-2 pb-2">
                        <table className="w-full border-collapse border-2 border-black">
                          <thead>
                            <tr>
                              <th className={head}>Project / Dept. No.</th>
                              <th className={head}>Emp. Code</th>
                              <th className={head}>Name</th>
                              <th className={head}>Nationality</th>
                              <th className={head}>Passport / Civil ID No.</th>
                              <th className={`${head} w-1/4`}>Designation</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="text-center font-semibold h-14">
                              <td className={cell}>{o.costCenter}</td>
                              <td className={`${cell} font-mono`}>{o.employeeId}</td>
                              <td className={cell}>{o.employeeName}</td>
                              <td className={cell}>{o.nationality}</td>
                              <td className={cell}>{[o.passportNo, o.civilId].filter(Boolean).join(' / ')}</td>
                              <td className={cell}>{o.title}{o.roomGrade ? ` (${o.roomGrade})` : ''}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      <div className="px-2 pb-2">
                        <table className="w-full border-collapse border-2 border-black">
                          <thead>
                            <tr>
                              <th rowSpan={2} className={`${head} w-16`}>Sl. No.</th>
                              <th rowSpan={2} className={head}>List of Materials</th>
                              <th colSpan={2} className={head}>Total Qty Issued</th>
                              <th rowSpan={2} className={`${head} w-44`}>Accommodation Request Ref. No. & Date</th>
                              <th rowSpan={2} className={`${head} w-36`}>Assigned Camp No.</th>
                              <th rowSpan={2} className={`${head} w-28`}>Assigned Room No.</th>
                            </tr>
                            <tr>
                              <th className={`${head} w-16`}>YES</th>
                              <th className={`${head} w-16`}>No</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              { label: 'Mattress', key: 'mattress' },
                              { label: 'Pillow', key: 'pillow' },
                              { label: 'Bedsheet', key: 'bedsheet' },
                              { label: 'Blanket', key: 'blanket' }
                            ].map((m, idx) => {
                              const isIssued = reportPreviewModal.materials?.[m.key] !== false;
                              return (
                                <tr key={m.key}>
                                  <td className={`${cell} text-center`}>{idx + 1}</td>
                                  <td className={`${cell} font-semibold`}>{m.label}</td>
                                  <td className={`${cell} text-center font-bold`}>{isIssued ? '1' : ''}</td>
                                  <td className={`${cell} text-center font-bold`}>{isIssued ? '' : '✓'}</td>
                                  {idx === 0 && <td rowSpan={5} className={`${cell} text-center align-middle font-mono`}>{refText}</td>}
                                  {idx === 0 && <td rowSpan={5} className={`${cell} text-center align-middle font-bold`}>{o.campNo}</td>}
                                  {idx === 0 && <td rowSpan={5} className={`${cell} text-center align-middle font-mono font-bold`}>{o.roomNo}</td>}
                                </tr>
                              );
                            })}
                            <tr>
                              <td className={`${cell} h-7`}></td><td className={cell}></td><td className={cell}></td><td className={cell}></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      <div className="px-3 pb-2">
                        <div className="font-bold underline">Note:</div>
                        <div className="pl-6 italic font-semibold">Employee has to return the received items in case of vacating the accommodation.</div>
                      </div>

                      <div className="px-2 pb-2">
                        <table className="w-full border-collapse border-2 border-black">
                          <thead>
                            <tr>
                              <th className={`${cell} w-28`}></th>
                              <th className={head}>Requested by</th>
                              <th className={head}>Issued by</th>
                              <th className={head}>Approved by</th>
                            </tr>
                          </thead>
                          <tbody>
                            {['Name:', 'Designation:', 'Signature:', 'Date:'].map(l => (
                              <tr key={l} className="h-9">
                                <td className={`${cell} font-bold`}>{l}</td>
                                <td className={cell}></td>
                                <td className={cell}></td>
                                <td className={cell}></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="flex justify-between items-center pt-2 text-[11px]">
                      <span>{formSettings.issueNo}/ {formSettings.issueDate}</span>
                      <span>Page 1 of 1</span>
                      <span>{formSettings.formNo}</span>
                    </div>

                    {isSuperAdmin && (
                      <div data-no-print="true" className="mt-3 border border-dashed border-slate-300 rounded-xl p-3 bg-slate-50">
                        {!footerDraft ? (
                          <button type="button" onClick={() => setFooterDraft({ ...formSettings })} className="text-cyan-700 font-bold hover:underline cursor-pointer">
                            Edit form footer (issue / revision no. and date for all forms; form no. for this form)
                          </button>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-2">
                              <label className="block"><span className="font-semibold">Issue / Revision No.</span>
                                <input value={footerDraft.issueNo} onChange={e => setFooterDraft({ ...footerDraft, issueNo: e.target.value })} className="w-full border rounded-lg px-2 py-1 bg-white" placeholder="Issue 2.0" />
                              </label>
                              <label className="block"><span className="font-semibold">Issue Date</span>
                                <input value={footerDraft.issueDate} onChange={e => setFooterDraft({ ...footerDraft, issueDate: e.target.value })} className="w-full border rounded-lg px-2 py-1 bg-white" placeholder="13-Apr-2025" />
                              </label>
                              <label className="block"><span className="font-semibold">Form No.</span>
                                <input value={footerDraft.formNo} onChange={e => setFooterDraft({ ...footerDraft, formNo: e.target.value })} className="w-full border rounded-lg px-2 py-1 bg-white" placeholder="MSP 150/ Form 04" />
                              </label>
                            </div>
                            <div className="flex gap-2">
                              <button type="button" onClick={handleSaveFooter} className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg font-bold cursor-pointer">Save footer</button>
                              <button type="button" onClick={() => setFooterDraft(null)} className="px-3 py-1.5 border rounded-lg font-semibold cursor-pointer">Cancel</button>
                            </div>
                            <div className="text-[11px] text-slate-500">Saved for every printed Material Issuance Form from now on.</div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {reportPreviewModal.type === 'summary' && (() => {
                const yest = new Date(Date.now() - 86400000);
                const yestText = yest.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-');
                const nowText = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '/');
                const c = 'border border-black px-2 py-1';
                const h = `${c} text-center font-bold bg-slate-100`;
                const blankRows = Math.max(0, 12 - camps.length);
                return (
                  <div className="text-xs">
                    <div className="flex items-center justify-between pb-3">
                      <img src={dhowLogoImg} alt="Dhow" className="h-10 w-auto" />
                      <h2 className="text-base font-bold uppercase">CAMP OCCUPANCY SUMMARY STATUS</h2>
                      <span className="w-14"></span>
                    </div>
                    <div className="border-2 border-black p-1.5 space-y-1.5">
                      <div className="flex justify-end items-center gap-2 font-bold">
                        <span>Date:</span><span className="border border-black px-6 py-0.5 font-normal">{nowText}</span>
                      </div>
                      <table className="w-full border-collapse">
                        <thead>
                          <tr>
                            <th className={h}>Sr. No.</th>
                            <th className={h}>Accommodation No.</th>
                            <th className={h}>Total Capacity [No. of Beds]</th>
                            <th className={h}>Total Bed Space Occupied as on {yestText}</th>
                            <th className={h}>Vacation</th>
                            <th className={h}>RTD</th>
                            <th className={h}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {camps.map((camp, idx) => {
                            let cap = 0;
                            camp.floors.forEach(fl => fl.flats.forEach(ft => ft.rooms.forEach(rm => { cap += rm.capacity; })));
                            const inCamp = occupants.filter(o => o.campNo === camp.campNo);
                            const onJob = inCamp.filter(o => o.employeeStatus === 'On Job').length;
                            const onLeave = inCamp.filter(o => o.employeeStatus === 'On Leave').length;
                            const rtdCount = rtdLogs.filter(r => r.vacatedCampNo === camp.campNo).length;
                            return (
                              <tr key={camp.id} className="text-center">
                                <td className={c}>{idx + 1}</td>
                                <td className={`${c} text-left`}>{camp.campNo} ({camp.campArea})</td>
                                <td className={c}>{cap}</td>
                                <td className={c}>{onJob + onLeave}</td>
                                <td className={c}>{onLeave}</td>
                                <td className={c}>{rtdCount}</td>
                                <td className={`${c} text-left`}>{cap - (onJob + onLeave)} Beds Vacant</td>
                              </tr>
                            );
                          })}
                          {Array.from({ length: blankRows }).map((_, i) => (
                            <tr key={`b${i}`}>{Array.from({ length: 7 }).map((__, k) => <td key={k} className={`${c} h-5`}></td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                      <table className="w-full border-collapse">
                        <tbody>
                          <tr><td colSpan={4} className={h}>Inspection Details</td></tr>
                          <tr>
                            <td className={`${c} font-bold w-1/4`}>Type of Inspection:</td><td className={`${c} w-1/4`}></td>
                            <td className={`${c} font-bold w-1/4`}>Conducted at:</td><td className={`${c} w-1/4`}></td>
                          </tr>
                          <tr>
                            <td className={`${c} font-bold`}>Camp Boss's Weekly Inspection conducted at:</td><td colSpan={3} className={c}></td>
                          </tr>
                        </tbody>
                      </table>
                      <table className="w-full border-collapse">
                        <tbody>
                          <tr><td colSpan={3} className={h}>Accommodation Department Head's approval</td></tr>
                          <tr><td colSpan={3} className={`${c} h-14 align-top`}>Remarks:</td></tr>
                          <tr>
                            <td className={`${c} font-bold`}>Name:</td>
                            <td className={`${c} font-bold`}>Signature:</td>
                            <td className={`${c} font-bold`}>Date:</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {previewFooter('MSP 150/ Form 05')}
                  </div>
                );
              })()}

              {reportPreviewModal.type === 'daily' && (() => {
                const campInfo = reportPreviewModal.camp || activeCamp;
                const list = occupants.filter(o => o.campNo === campInfo?.campNo);
                const c = 'border border-black px-1.5 py-1';
                const h = `${c} text-center font-bold bg-slate-100`;
                const blank = Math.max(0, 22 - list.length);
                return (
                  <div className="text-xs">
                    <div className="flex items-start justify-between">
                      <img src={dhowLogoImg} alt="Dhow" className="h-10 w-auto" />
                      <h2 className="text-base font-bold uppercase text-center pt-1">DAILY OCCUPANCY REPORT</h2>
                      <div className="text-right text-[11px]">
                        <div>Doc. Ref. No.:</div>
                        <div>Date: {todayStr}</div>
                      </div>
                    </div>
                    <div className="flex items-end gap-2 pt-5 pb-1.5">
                      <span>Accommodation No.:</span>
                      <span className="border-b border-black min-w-[160px] px-1 font-semibold">{campInfo?.campNo}</span>
                      <span className="ml-auto">Area:</span>
                      <span className="border-b border-black min-w-[160px] px-1 font-semibold">{campInfo?.campArea}</span>
                    </div>
                    <table className="w-full border-collapse">
                      <thead>
                        <tr>
                          <th rowSpan={2} className={h}>Sr. No.</th>
                          <th colSpan={4} className={h}>Employee</th>
                          <th colSpan={2} className={h}>Occupancy</th>
                          <th colSpan={2} className={h}>Date</th>
                          <th rowSpan={2} className={h}>Entered by</th>
                        </tr>
                        <tr>
                          <th className={h}>Code*</th>
                          <th className={h}>Name</th>
                          <th className={h}>Designation</th>
                          <th className={h}>Project/ Dept. No.</th>
                          <th className={h}>Room No.</th>
                          <th className={h}>Status</th>
                          <th className={h}>Arrival</th>
                          <th className={h}>Leaving</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((occ, idx) => (
                          <tr key={occ.employeeId} className="text-center">
                            <td className={c}>{idx + 1}</td>
                            <td className={c}>{occ.employeeId}</td>
                            <td className={`${c} text-left`}>{occ.employeeName}</td>
                            <td className={`${c} text-left`}>{occ.title}</td>
                            <td className={c}>{occ.costCenter}</td>
                            <td className={c}>{occ.roomNo}</td>
                            <td className={c}>{statusLabel(occ.employeeStatus)}</td>
                            <td className={c}>{occ.entryDate ? String(occ.entryDate).slice(0, 10) : ''}</td>
                            <td className={c}>{occ.exitDate ? String(occ.exitDate).slice(0, 10) : '-'}</td>
                            <td className={c}></td>
                          </tr>
                        ))}
                        {Array.from({ length: blank }).map((_, i) => (
                          <tr key={`b${i}`}>{Array.from({ length: 10 }).map((__, k) => <td key={k} className={`${c} h-5`}></td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="text-[9px] italic pt-1">Note: * - Employee code refers herein Al Dhow ID No, Civil ID No. and Passport No.</div>
                    {previewFooter('MSP 150/ Form 03')}
                  </div>
                );
              })()}

              {reportPreviewModal.type === 'relocation' && reportPreviewModal.record && (() => {
                const rec = reportPreviewModal.record;
                const c = 'border border-black px-1.5 py-1';
                const h = `${c} text-center font-bold bg-slate-100`;
                return (
                  <div className="text-xs">
                    <div className="flex items-start justify-between">
                      <img src={dhowLogoImg} alt="Dhow" className="h-10 w-auto" />
                      <div className="text-center">
                        <h2 className="text-base font-bold uppercase">OCCUPANTS RELOCATION FORM</h2>
                        <div className="text-[10px] italic">(For Accommodation Department Use only)</div>
                      </div>
                      <div className="text-right text-[11px]">
                        <div>Doc. Ref. No.: {rec.docRef}</div>
                        <div>Date: {todayStr}</div>
                      </div>
                    </div>
                    <div className="border-2 border-black mt-3">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr>
                            <th className={h}>Sr. No.</th>
                            <th className={h}>Employee ID</th>
                            <th className={h}>Employee Name</th>
                            <th className={h}>Designation</th>
                            <th className={h}>From</th>
                            <th className={h}>To</th>
                            <th className={h}>Date of Relocation</th>
                            <th className={h}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="text-center">
                            <td className={c}>1</td>
                            <td className={c}>{rec.employeeId}</td>
                            <td className={`${c} text-left`}>{rec.employeeName}</td>
                            <td className={c}>{rec.title}</td>
                            <td className={c}>{rec.fromRoom}</td>
                            <td className={c}>{rec.toRoom}</td>
                            <td className={c}>{rec.relocationDate}</td>
                            <td className={`${c} text-left`}>[Ref: {rec.docRef}] {rec.reason}</td>
                          </tr>
                          {Array.from({ length: 12 }).map((_, i) => (
                            <tr key={`b${i}`}>{Array.from({ length: 8 }).map((__, k) => <td key={k} className={`${c} h-5`}></td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                      <table className="w-full border-collapse">
                        <thead>
                          <tr>
                            <th className={`${h} w-28`}></th>
                            <th className={h}>Prepared by</th>
                            <th className={h}>Reviewed by</th>
                            <th className={h}>Approved by</th>
                          </tr>
                        </thead>
                        <tbody>
                          {['Name', 'Designation:', 'Signature:', 'Date:'].map(l => (
                            <tr key={l} className="h-6">
                              <td className={`${c} font-bold`}>{l}</td><td className={c}></td><td className={c}></td><td className={c}></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {previewFooter('MSP 150/ Form 06')}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* INVOICE PREVIEW MODAL                                               */}
      {/* =================================================================== */}
      {selectedInvoiceModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex justify-between items-center border-b pb-3 no-print">
              <span className="font-mono font-bold text-slate-800">INVOICE PREVIEW — {selectedInvoiceModal.costCenter}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printFormattedElement('invoice-print-area', `INV-${selectedInvoiceModal.costCenter}-${billingPeriod}`, false, { fit: 'flow' })}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                </button>
                <button type="button" onClick={() => setSelectedInvoiceModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div id="invoice-print-area" className="p-6 bg-white text-black font-sans space-y-4 border border-slate-300">
              <div className="flex items-center justify-between border-b-2 border-black pb-3">
                <DhowLogo className="h-9 w-auto" />
                <div className="text-center">
                  <h2 className="text-sm font-black tracking-wider uppercase">PROJECT ACCOMMODATION RECHARGE INVOICE</h2>
                  <p className="text-[11px] text-slate-600 font-semibold">Master Cost Center: {masterCostCenter} • Billing Period: {billingPeriod}</p>
                </div>
                <div className="text-right font-mono text-[11px]">
                  <div><strong>Inv No:</strong> INV-{selectedInvoiceModal.costCenter}</div>
                  <div><strong>Date:</strong> {todayStr}</div>
                </div>
              </div>

              <div className="border border-black p-3 bg-slate-50 grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Client / Project Site</div>
                  <div className="text-xs font-bold text-slate-900">{selectedInvoiceModal.costCenter} — {selectedInvoiceModal.projectName}</div>
                  <div className="text-[11px] text-slate-700">Division: {selectedInvoiceModal.division}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Total Assigned Occupants</div>
                  <div className="text-xs font-bold text-cyan-800">{selectedInvoiceModal.totalOccupants} Active Personnel</div>
                </div>
              </div>

              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-center font-bold">
                    <th className="border border-black p-2">Description / Grade</th>
                    <th className="border border-black p-2">Headcount / Beds</th>
                    <th className="border border-black p-2">Unit Rate (KWD)</th>
                    <th className="border border-black p-2">Subtotal (KWD)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black p-2 font-semibold">Non-Manual Accommodation Beds</td>
                    <td className="border border-black p-2 text-center">{selectedInvoiceModal.nonManualBeds} Beds</td>
                    <td className="border border-black p-2 text-center">{Number(rates.nonManual || 0).toFixed(3)} KWD</td>
                    <td className="border border-black p-2 text-right font-mono font-bold">{selectedInvoiceModal.nonManualAmountKWD.toFixed(3)} KWD</td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 font-semibold">Manual Accommodation Beds</td>
                    <td className="border border-black p-2 text-center">{selectedInvoiceModal.manualBeds} Beds</td>
                    <td className="border border-black p-2 text-center">{Number(rates.manual || 0).toFixed(3)} KWD</td>
                    <td className="border border-black p-2 text-right font-mono font-bold">{selectedInvoiceModal.manualAmountKWD.toFixed(3)} KWD</td>
                  </tr>
                  {selectedInvoiceModal.otherCostKWD > 0 && (
                    <tr>
                      <td className="border border-black p-2 font-semibold">
                        Miscellaneous / Others Cost ({selectedInvoiceModal.otherCostDesc || 'General Utilities'})
                      </td>
                      <td className="border border-black p-2 text-center">1 Lump Sum</td>
                      <td className="border border-black p-2 text-center">Custom</td>
                      <td className="border border-black p-2 text-right font-mono font-bold">{selectedInvoiceModal.otherCostKWD.toFixed(3)} KWD</td>
                    </tr>
                  )}
                  <tr className="bg-slate-100 font-bold">
                    <td colSpan={3} className="border border-black p-2 text-right uppercase">Grand Total Recharge:</td>
                    <td className="border border-black p-2 text-right font-mono text-cyan-900 text-sm">
                      {selectedInvoiceModal.totalAmountKWD.toFixed(3)} KWD
                    </td>
                  </tr>
                </tbody>
              </table>

              <div>
                <div className="text-xs font-bold uppercase mb-1">Occupant List ({selectedInvoiceModal.totalOccupants} Personnel)</div>
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-center font-bold">
                      <th className="border border-black p-1.5 w-10">#</th>
                      <th className="border border-black p-1.5">Emp ID</th>
                      <th className="border border-black p-1.5 text-left">Name</th>
                      <th className="border border-black p-1.5">Room No</th>
                      <th className="border border-black p-1.5">Days in camp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedInvoiceModal.occupantRows.length === 0 && (
                      <tr><td colSpan={5} className="border border-black p-2 text-center text-slate-500">No occupants billed in this period.</td></tr>
                    )}
                    {selectedInvoiceModal.occupantRows.map((r, i) => (
                      <tr key={`${r.employeeId}-${r.roomNo}-${i}`} style={{ breakInside: 'avoid' }}>
                        <td className="border border-black p-1.5 text-center">{i + 1}</td>
                        <td className="border border-black p-1.5 text-center font-mono font-bold">{r.employeeId}</td>
                        <td className="border border-black p-1.5">{r.employeeName}</td>
                        <td className="border border-black p-1.5 text-center font-mono">{r.roomNo}</td>
                        <td className="border border-black p-1.5 text-center">{r.days}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-4 border-t border-slate-300 grid grid-cols-2 gap-6 text-[11px]">
                <div>
                  <div className="font-bold text-slate-800">Payment Terms & Instructions:</div>
                  <p className="text-slate-600 mt-0.5">Payable upon receipt to Dhow Engineering General Trading & Contracting Co. Account # KW-DHOW-001.</p>
                </div>
                <div className="text-right space-y-4">
                  <div>
                    <span className="font-bold">Authorized Signatory:</span>
                    <div className="h-8"></div>
                    <div className="border-t border-black w-48 ml-auto pt-1 font-semibold">Accommodation Department Head</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {historyOccupant && (
        <OccupantHistoryModal
          occupant={occupants.find(o => o.employeeId === historyOccupant.employeeId) || historyOccupant}
          leaveLogs={leaveLogs}
          misconductLogs={misconductLogs}
          maintenanceLogs={maintenanceLogs}
          transferRequests={transferRequests}
          rtdLogs={rtdLogs}
          rates={rates}
          todayStr={todayStr}
          onClose={() => setHistoryOccupant(null)}
        />
      )}

      {/* =================================================================== */}
      {/* MODAL: EXTRA INVOICES (Transport / Consumables / ...)               */}
      {/* =================================================================== */}
      {extraInvoiceModal && (() => {
        const categories = [['Transport', 'TRN'], ['Consumables', 'CON'], ['Maintenance', 'MNT'], ['Other', 'OTH']];
        const codeOf = Object.fromEntries(categories);
        const lines = extraInvoiceLines.filter(l => l.costCenter === extraInvoiceModal.costCenter && l.billingPeriod === billingPeriod);
        const catLines = lines.filter(l => l.category === extraInvoiceCategory);
        const total = catLines.reduce((acc, l) => acc + Math.round(l.quantity * l.unitRateKwd * 1000), 0) / 1000;
        const invNo = `INV-${extraInvoiceModal.costCenter}-${codeOf[extraInvoiceCategory]}-${billingPeriod.replace(' ', '-').toUpperCase()}`;
        return (
          <div className="fixed inset-0 bg-slate-900/70 z-[55] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl text-xs">
              <div className="flex items-center justify-between border-b pb-3">
                <span className="font-mono font-bold text-slate-800">EXTRA INVOICES — {extraInvoiceModal.costCenter} • {billingPeriod}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => printFormattedElement('extra-invoice-print-area', invNo, false, { fit: 'flow' })}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                  </button>
                  <button type="button" onClick={() => setExtraInvoiceModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-5 h-5" /></button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {categories.map(([cat]) => {
                  const n = lines.filter(l => l.category === cat).length;
                  return (
                    <button key={cat} type="button" onClick={() => setExtraInvoiceCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg font-bold border cursor-pointer ${extraInvoiceCategory === cat ? 'bg-cyan-600 text-white border-cyan-600' : 'bg-slate-50 text-slate-700 border-slate-300'}`}>
                      {cat} Invoice ({n})
                    </button>
                  );
                })}
              </div>

              {isSuperAdmin ? (
                <form onSubmit={handleAddExtraLine} className="p-3 bg-purple-50/60 border border-purple-200 rounded-xl grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-5">
                    <label className="block font-semibold text-slate-600 mb-1">Description ({extraInvoiceCategory})</label>
                    <input type="text" required value={extraLineForm.description} onChange={e => setExtraLineForm({ ...extraLineForm, description: e.target.value })} placeholder="e.g. Staff bus, 2 trips/day" className="w-full border rounded-lg px-2.5 py-1.5" />
                  </div>
                  <div className="col-span-2">
                    <label className="block font-semibold text-slate-600 mb-1">Qty</label>
                    <input type="number" step="0.001" min="0.001" required value={extraLineForm.quantity} onChange={e => setExtraLineForm({ ...extraLineForm, quantity: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 text-right font-mono" />
                  </div>
                  <div className="col-span-3">
                    <label className="block font-semibold text-slate-600 mb-1">Unit Rate (KWD)</label>
                    <input type="number" step="0.001" min="0" required value={extraLineForm.unitRateKwd} onChange={e => setExtraLineForm({ ...extraLineForm, unitRateKwd: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 text-right font-mono" />
                  </div>
                  <div className="col-span-2">
                    <button type="submit" className="w-full px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-bold cursor-pointer">+ Add</button>
                  </div>
                </form>
              ) : (
                <p className="text-slate-500">Only a Super Admin can add or remove charges. You can still view and print these invoices.</p>
              )}

              <div id="extra-invoice-print-area" className="p-6 bg-white text-black font-sans space-y-4 border border-slate-300">
                <div className="flex items-center justify-between border-b-2 border-black pb-3">
                  <DhowLogo className="h-9 w-auto" />
                  <div className="text-center">
                    <h2 className="text-sm font-black tracking-wider uppercase">{extraInvoiceCategory.toUpperCase()} RECHARGE INVOICE</h2>
                    <p className="text-[11px] text-slate-600 font-semibold">Master Cost Center: {masterCostCenter} • Billing Period: {billingPeriod}</p>
                  </div>
                  <div className="text-right font-mono text-[11px]">
                    <div><strong>Inv No:</strong> {invNo}</div>
                    <div><strong>Date:</strong> {todayStr}</div>
                  </div>
                </div>
                <div className="border border-black p-3 bg-slate-50">
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Client / Project Site</div>
                  <div className="text-xs font-bold text-slate-900">{extraInvoiceModal.costCenter} — {extraInvoiceModal.projectName}</div>
                  <div className="text-[11px] text-slate-700">Division: {extraInvoiceModal.division}</div>
                </div>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-center font-bold">
                      <th className="border border-black p-2 w-10">#</th>
                      <th className="border border-black p-2 text-left">Description</th>
                      <th className="border border-black p-2">Qty</th>
                      <th className="border border-black p-2">Unit Rate (KWD)</th>
                      <th className="border border-black p-2">Amount (KWD)</th>
                      {isSuperAdmin && <th className="border border-black p-2 print:hidden" data-no-print="true"></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {catLines.length === 0 && (
                      <tr><td colSpan={isSuperAdmin ? 6 : 5} className="border border-black p-3 text-center text-slate-500">No {extraInvoiceCategory.toLowerCase()} charges added for this period yet.</td></tr>
                    )}
                    {catLines.map((l, i) => (
                      <tr key={l.id}>
                        <td className="border border-black p-2 text-center">{i + 1}</td>
                        <td className="border border-black p-2">{l.description}</td>
                        <td className="border border-black p-2 text-center font-mono">{l.quantity}</td>
                        <td className="border border-black p-2 text-center font-mono">{l.unitRateKwd.toFixed(3)}</td>
                        <td className="border border-black p-2 text-right font-mono font-bold">{(Math.round(l.quantity * l.unitRateKwd * 1000) / 1000).toFixed(3)}</td>
                        {isSuperAdmin && <td className="border border-black p-1 text-center" data-no-print="true"><button type="button" onClick={() => handleDeleteExtraLine(l.id)} className="text-rose-600 font-bold cursor-pointer">Remove</button></td>}
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-bold">
                      <td colSpan={4} className="border border-black p-2 text-right uppercase">Total Recharge:</td>
                      <td className="border border-black p-2 text-right font-mono text-cyan-900 text-sm">{total.toFixed(3)} KWD</td>
                      {isSuperAdmin && <td className="border border-black p-2" data-no-print="true"></td>}
                    </tr>
                  </tbody>
                </table>
                <div className="pt-4 border-t border-slate-300 grid grid-cols-2 gap-6 text-[11px]">
                  <div>
                    <div className="font-bold text-slate-800">Payment Terms & Instructions:</div>
                    <p className="text-slate-600 mt-0.5">Payable upon receipt to Dhow Engineering General Trading & Contracting Co. Account # KW-DHOW-001.</p>
                  </div>
                  <div className="text-right">
                    <span className="font-bold">Authorized Signatory:</span>
                    <div className="h-8"></div>
                    <div className="border-t border-black w-48 ml-auto pt-1 font-semibold">Accommodation Department Head</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* MODAL: BED RELOCATION                                               */}
      {/* =================================================================== */}
      {relocatingOccupant && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-cyan-600" /> Relocate Occupant #{relocatingOccupant.employeeId}
              </h3>
              <button onClick={() => setRelocatingOccupant(null)} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleExecuteRelocation} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Target Camp</label>
                  <select
                    value={relocationForm.targetCampId}
                    onChange={(e) => {
                      const cId = e.target.value;
                      const c = camps.find(cmp => cmp.id === cId);
                      const fl = c?.floors[0];
                      const ft = fl?.flats[0];
                      const rm = ft?.rooms.find(r => r.occupants.length < r.capacity) || ft?.rooms[0];
                      setRelocationForm({
                        ...relocationForm,
                        targetCampId: cId,
                        targetFloorNo: fl?.floorNo || 1,
                        targetFlatCode: ft?.flatCode || '',
                        targetRoomNo: rm?.roomNo || ''
                      });
                    }}
                    className="w-full border rounded-xl px-3 py-2 font-bold"
                  >
                    {activeCamps.map(c => <option key={c.id} value={c.id}>{c.campNo} ({c.campArea})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Target Floor</label>
                  <select
                    value={relocationForm.targetFloorNo}
                    onChange={(e) => {
                      const flNo = Number(e.target.value);
                      const c = camps.find(cmp => cmp.id === relocationForm.targetCampId);
                      const fl = c?.floors.find(f => f.floorNo === flNo);
                      const ft = fl?.flats[0];
                      const rm = ft?.rooms.find(r => r.occupants.length < r.capacity) || ft?.rooms[0];
                      setRelocationForm({
                        ...relocationForm,
                        targetFloorNo: flNo,
                        targetFlatCode: ft?.flatCode || '',
                        targetRoomNo: rm?.roomNo || ''
                      });
                    }}
                    className="w-full border rounded-xl px-3 py-2 font-bold"
                  >
                    {camps.find(c => c.id === relocationForm.targetCampId)?.floors.map(f => (
                      <option key={f.floorNo} value={f.floorNo}>Floor {f.floorNo}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Target Flat</label>
                  <select
                    value={relocationForm.targetFlatCode}
                    onChange={(e) => {
                      const ftCode = e.target.value;
                      const c = camps.find(cmp => cmp.id === relocationForm.targetCampId);
                      const fl = c?.floors.find(f => f.floorNo === Number(relocationForm.targetFloorNo));
                      const ft = fl?.flats.find(f => f.flatCode === ftCode);
                      const rm = ft?.rooms.find(r => r.occupants.length < r.capacity) || ft?.rooms[0];
                      setRelocationForm({ ...relocationForm, targetFlatCode: ftCode, targetRoomNo: rm?.roomNo || '' });
                    }}
                    className="w-full border rounded-xl px-3 py-2 font-mono font-bold"
                  >
                    {camps
                      .find(c => c.id === relocationForm.targetCampId)
                      ?.floors.find(f => f.floorNo === Number(relocationForm.targetFloorNo))
                      ?.flats.map(ft => <option key={ft.flatCode} value={ft.flatCode}>Flat {ft.flatCode} ({ft.roomGrade})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Target Room</label>
                  <select
                    value={relocationForm.targetRoomNo}
                    onChange={(e) => setRelocationForm({ ...relocationForm, targetRoomNo: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 font-mono font-bold text-cyan-700"
                  >
                    {camps
                      .find(c => c.id === relocationForm.targetCampId)
                      ?.floors.find(f => f.floorNo === Number(relocationForm.targetFloorNo))
                      ?.flats.find(ft => ft.flatCode === relocationForm.targetFlatCode)
                      ?.rooms.map(rm => (
                        <option key={rm.roomNo} value={rm.roomNo}>
                          Room {rm.roomNo} ({rm.capacity - rm.occupants.length} beds free)
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Document Reference # (Doc. Ref) *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. REL-2026-104"
                    value={relocationForm.docRef}
                    onChange={e => setRelocationForm({ ...relocationForm, docRef: e.target.value })}
                    className="w-full border border-cyan-400 bg-cyan-50/30 rounded-xl px-3 py-2 font-mono font-bold text-cyan-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{relocatingOccupant?.employeeStatus === 'Unassigned' ? 'Entry Date (check-in to this bed)' : 'Transfer Date'}</label>
                  <input type="date" required value={relocationForm.transferDate} onChange={e => setRelocationForm({ ...relocationForm, transferDate: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-mono" />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Transfer / Shift Reason</label>
                <input type="text" required value={relocationForm.reason} onChange={e => setRelocationForm({ ...relocationForm, reason: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setRelocatingOccupant(null)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl font-bold cursor-pointer">
                  Confirm Shift & Preview Relocation Form
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ADD BUILDING MODAL                                                  */}
      {/* =================================================================== */}
      
      {/* RESTORED MODALS */}
            {viewingEmployeeDossier && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2.5">
                <EmployeePhoto employeeId={viewingEmployeeDossier.employeeId} className="w-14 h-14 rounded-xl border shadow-sm">
                  <div className="w-10 h-10 rounded-xl bg-cyan-600 text-white flex items-center justify-center font-mono font-bold text-base shadow-sm">
                    #{viewingEmployeeDossier.employeeId}
                  </div>
                </EmployeePhoto>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{viewingEmployeeDossier.employeeName}</h3>
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold border border-blue-200">
                      {viewingEmployeeDossier.productiveType || 'Direct Employee (DE)'}
                    </span>
                  </div>
                  <p className="text-slate-500 font-medium">
                    {viewingEmployeeDossier.title} • {viewingEmployeeDossier.division} ({viewingEmployeeDossier.costCenter})
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHistoryOccupant(viewingEmployeeDossier)}
                  className="px-3 py-1.5 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Full History
                </button>
                {canEditOccupants && (
                  <button
                    type="button"
                    onClick={() => {
                      const occ = viewingEmployeeDossier;
                      setViewingEmployeeDossier(null);
                      setEditingEmployeeModal({ ...occ, originalId: occ.employeeId });
                    }}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Details
                  </button>
                )}
                <button type="button" onClick={() => setViewingEmployeeDossier(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 bg-slate-50 border rounded-xl">
                <div className="text-slate-400 font-medium">Civil ID</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">{viewingEmployeeDossier.civilId || 'N/A'}</div>
              </div>
              <div className="p-3 bg-slate-50 border rounded-xl">
                <div className="text-slate-400 font-medium">Passport #</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">{viewingEmployeeDossier.passportNo || 'N/A'}</div>
              </div>
              <div className="p-3 bg-slate-50 border rounded-xl">
                <div className="text-slate-400 font-medium">Mobile</div>
                <div className="font-mono font-bold text-cyan-700 mt-0.5">{viewingEmployeeDossier.mobileNo || 'N/A'}</div>
              </div>
              <div className="p-3 bg-slate-50 border rounded-xl">
                <div className="text-slate-400 font-medium">Nationality</div>
                <div className="font-bold text-slate-900 mt-0.5">{viewingEmployeeDossier.nationality}</div>
              </div>
              <div className="p-3 bg-slate-50 border rounded-xl">
                <div className="text-slate-400 font-medium">Status</div>
                <div className="mt-0.5 font-bold text-emerald-700">{statusLabel(viewingEmployeeDossier.employeeStatus)}</div>
              </div>
            </div>

            <div className="p-4 bg-gradient-to-r from-cyan-50 to-blue-50 border border-cyan-200 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-black uppercase tracking-wider text-cyan-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-cyan-600" /> Current Room Allocation
                </span>
                <span className="font-bold px-2.5 py-1 rounded-lg bg-white text-cyan-700 border border-cyan-200">
                  {viewingEmployeeDossier.roomGrade} Grade
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <span className="text-slate-500">Camp:</span>
                  <div className="font-bold text-slate-900">{viewingEmployeeDossier.campNo}</div>
                </div>
                <div>
                  <span className="text-slate-500">Room:</span>
                  <div className="font-bold text-cyan-700 font-mono">Room {viewingEmployeeDossier.roomNo}</div>
                </div>
                <div>
                  <span className="text-slate-500">Entry Date & Ref:</span>
                  <div className="font-bold text-slate-900 font-mono">{viewingEmployeeDossier.entryDate} ({viewingEmployeeDossier.afrEntryRef || '150-04'})</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-cyan-200/60">
                <button
                  type="button"
                  onClick={() => setReportPreviewModal({
                    type: 'issuance',
                    occupant: viewingEmployeeDossier,
                    arrivalType: viewingEmployeeDossier.arrivalType || 'Local Residency Transfer',
                    docRef: viewingEmployeeDossier.afrEntryRef || '150-04',
                    materials: viewingEmployeeDossier.materialsIssued || { mattress: true, pillow: true, bedsheet: true, blanket: true }
                  })}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview Material Issuance (T3)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const occ = viewingEmployeeDossier;
                    setMisconductForm(prev => ({
                      ...prev,
                      employeeId: occ.employeeId,
                      employeeName: occ.employeeName,
                      title: occ.title,
                      division: occ.division,
                      costCenter: occ.costCenter,
                      campNo: occ.campNo,
                      roomNo: occ.roomNo,
                      contactNo: occ.mobileNo || '+965 '
                    }));
                    setShowMisconductModal(true);
                  }}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> File Misconduct (T5)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const occ = viewingEmployeeDossier;
                    setMaintenanceForm(prev => ({
                      ...prev,
                      reportedByEmpId: occ.employeeId,
                      employeeName: occ.employeeName,
                      floorNo: occ.floorNo || 1,
                      flatCode: occ.flatCode,
                      roomNo: occ.roomNo
                    }));
                    setShowMaintenanceModal(true);
                  }}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" /> Log Maintenance (T7)
                </button>

                {canEditOccupants && (
                  <button
                    onClick={() => {
                      const occ = viewingEmployeeDossier;
                      setViewingEmployeeDossier(null);
                      handleOpenRelocateModal(occ);
                    }}
                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" /> Relocate Bed
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-800 uppercase">Accommodation & Shift History Ledger</h4>
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
                {viewingEmployeeDossier.stayHistory && viewingEmployeeDossier.stayHistory.length > 0 ? (
                  viewingEmployeeDossier.stayHistory.map((hist, idx) => (
                    <div key={idx} className="border-l-2 border-cyan-600 pl-3">
                      <div className="font-bold text-slate-800">{hist.campNo} — Room {hist.roomNo} ({String(hist.startDate).slice(0, 10)} to {String(hist.endDate).slice(0, 10)})</div>
                      <div className="text-[11px] text-slate-600">{hist.reason}</div>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400 italic">No previous camp shifts recorded.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
            {editingCampModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">Edit Camp ({editingCampModal.campNo})</h3>
              <button onClick={() => setEditingCampModal(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveCampEdits} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Camp Code</label>
                  <input type="text" required value={editingCampModal.campNo} onChange={e => setEditingCampModal({ ...editingCampModal, campNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Camp Area</label>
                  <input type="text" required value={editingCampModal.campArea} onChange={e => setEditingCampModal({ ...editingCampModal, campArea: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
              </div>

              <div className="p-3.5 bg-slate-100 border rounded-xl flex items-center justify-between">
                <div className="font-bold">Total Floors: {editingCampModal.floors.length}</div>
                <div className="flex gap-2">
                  {editingCampModal.floors.length > 1 && (
                    <button type="button" onClick={handleRemoveTopFloorDraft} className="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg font-bold cursor-pointer">
                      - Remove Top Floor
                    </button>
                  )}
                  <button type="button" onClick={handleOpenAddFloorConfig} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold cursor-pointer">
                    + Add New Floor
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {editingCampModal.floors.map(fl => (
                  <div key={fl.floorNo} className="p-3 bg-slate-50 border rounded-lg">
                    <div className="flex items-center justify-between">
                    <span className="font-bold">Floor {fl.floorNo} ({fl.flats.length} Flats)</span>
                    <div className="flex gap-1.5">
                      {fl.flats.length > 1 && (
                        <button type="button" onClick={() => handleRemoveFlatFromFloor(fl.floorNo)} className="px-2 py-1 bg-rose-50 text-rose-700 border rounded font-semibold">- Flat</button>
                      )}
                      <button type="button" onClick={() => handleAddFlatWithGrade(fl.floorNo, 'Non-Manual')} className="px-2 py-1 bg-cyan-50 text-cyan-800 border rounded font-bold">+ NM Flat</button>
                      <button type="button" onClick={() => handleAddFlatWithGrade(fl.floorNo, 'Manual')} className="px-2 py-1 bg-amber-50 text-amber-800 border rounded font-bold">+ M Flat</button>
                    </div>
                    </div>
                    <div className="mt-2 space-y-1">
                      {fl.flats.map(ft => (
                        <div key={ft.flatCode} className="flex items-center justify-between bg-white border rounded-lg px-2.5 py-1.5">
                          <span className="font-mono font-bold text-slate-700">{ft.flatCode} <span className="font-sans font-normal text-slate-500">({ft.roomGrade})</span></span>
                          <span className="flex items-center gap-2">
                            <span className="text-slate-600">Rooms: <strong>{ft.rooms.length}</strong> ({ft.rooms.map(r => r.roomNo.split('-').pop()).join(', ')})</span>
                            <button type="button" onClick={() => handleChangeFlatRooms(fl.floorNo, ft.flatCode, -1)} className="px-2 py-0.5 bg-rose-50 text-rose-700 border rounded font-bold">- Room</button>
                            <button type="button" onClick={() => handleChangeFlatRooms(fl.floorNo, ft.flatCode, 1)} className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border rounded font-bold">+ Room</button>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Decommission Action */}
              {currentUser.permissions?.canDeleteCamps && (
                <div className="p-3.5 bg-rose-50/60 border border-rose-200 rounded-xl flex items-center justify-between">
                  <div>
                    <div className="font-bold text-rose-900">Decommission Camp Facility</div>
                    <div className="text-[11px] text-rose-700">Safely archives this building once zero occupants remain.</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const activeStaff = occupants.filter(o => o.campNo === editingCampModal.campNo && !o.employeeStatus.startsWith('RTD'));
                      if (activeStaff.length > 0) {
                        setDecommissionLockoutModal({ camp: editingCampModal, occupants: activeStaff });
                        return;
                      }
                      if (confirm(`Confirm decommissioning of ${editingCampModal.campNo}?`)) {
                        try {
                          setIsSyncing(true);
                          await apiFetch(`camps/${editingCampModal.campNo}/decommission`, 'PATCH');
                          setEditingCampModal(null);
                          await syncCloudDatabase();
                        } catch (err) { alert(err.message); } finally { setIsSyncing(false); }
                      }
                    }}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Decommission
                  </button>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setEditingCampModal(null)} className="px-4 py-2 bg-slate-100 rounded-xl font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold">Save Camp</button>
              </div>
            </form>
          </div>
        </div>
      )}
            {showAddFloorConfigModal && editingCampModal && (
        <div className="fixed inset-0 bg-slate-900/70 z-60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCampEdits} className="bg-white border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <h3 className="text-base font-bold">Configure Floor {editingCampModal.floors.length + 1}</h3>
            <div>
              <label className="block font-semibold mb-1">Total Flats</label>
              <input type="number" min="1" max="10" required value={newFloorDraft.flatsCount} onChange={e => setNewFloorDraft({ ...newFloorDraft, flatsCount: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Non-Manual Flats (2 beds/rm)</label>
              <input type="number" min="0" max={newFloorDraft.flatsCount} required value={newFloorDraft.nonManualFlats} onChange={e => setNewFloorDraft({ ...newFloorDraft, nonManualFlats: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold text-cyan-700" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddFloorConfigModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold">Add Floor</button>
            </div>
          </form>
        </div>
      )}
            {showManageCostCentersModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold">Project Cost Centers & Divisions</h3>
              <button onClick={() => setShowManageCostCentersModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
              <div className="font-bold text-blue-900">Operating Divisions ({divisions.length})</div>
              <div className="flex flex-wrap gap-2">
                {divisions.map(div => (
                  <span key={div} className="px-3 py-1 bg-white border rounded-lg font-bold flex items-center gap-1.5">
                    {div}
                    <button type="button" onClick={() => handleRemoveDivision(div)} className="text-rose-600 font-bold">×</button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddDivision} className="flex gap-2 pt-1">
                <input type="text" placeholder="New Division..." value={newDivisionInput} onChange={e => setNewDivisionInput(e.target.value)} className="bg-white border rounded-lg px-3 py-1.5 flex-1" />
                <button type="submit" className="px-3.5 py-1.5 bg-blue-700 text-white font-bold rounded-lg">+ Add Division</button>
              </form>
            </div>

            <form onSubmit={handleCreateCostCenter} className="grid grid-cols-3 gap-2 p-3 bg-slate-50 border rounded-xl">
              <input type="text" required placeholder="Code (1IDS040)" value={newCostCenterForm.code} onChange={e => setNewCostCenterForm({ ...newCostCenterForm, code: e.target.value })} className="border bg-white rounded-lg px-2.5 py-1.5 font-mono uppercase font-bold" />
              <input type="text" required placeholder="Project Name" value={newCostCenterForm.name} onChange={e => setNewCostCenterForm({ ...newCostCenterForm, name: e.target.value })} className="border bg-white rounded-lg px-2.5 py-1.5" />
              <div className="flex gap-2">
                <select value={newCostCenterForm.division} onChange={e => setNewCostCenterForm({ ...newCostCenterForm, division: e.target.value })} className="border bg-white rounded-lg px-2 py-1.5 flex-1 font-bold">
                  {divisions.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <button type="submit" className="px-4 py-1.5 bg-cyan-600 text-white font-bold rounded-lg">Add</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {showExcelImportModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-5xl w-full p-6 space-y-4 shadow-2xl text-xs max-h-[92vh] overflow-y-auto flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-6 h-6 text-emerald-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Import Preview: {excelImportFileName}
                  </h3>
                  <p className="text-slate-500 font-medium">
                    Review and validate employee bed allocations before committing to the database.
                  </p>
                </div>
              </div>
              <button onClick={() => setShowExcelImportModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Import Telemetry Bar */}
            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="p-3 bg-slate-50 border rounded-xl">
                <span className="text-slate-500 font-medium">Total Rows Parsed:</span>
                <div className="text-xl font-black text-slate-900 mt-0.5">{excelImportStats.total}</div>
              </div>
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                <span className="text-emerald-800 font-medium">Ready to Commit:</span>
                <div className="text-xl font-black text-emerald-700 mt-0.5">{excelImportStats.valid}</div>
              </div>
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
                <span className="text-rose-800 font-medium">Conflict / Errors:</span>
                <div className="text-xl font-black text-rose-700 mt-0.5">{excelImportStats.errors}</div>
              </div>
            </div>

            {/* Table of Parsed Rows */}
            <div className="border border-slate-200 rounded-xl overflow-x-auto flex-1 max-h-96">
              <table className="w-full text-left whitespace-nowrap">
                <thead className="bg-slate-100 text-slate-600 font-mono text-[10px] uppercase border-b sticky top-0">
                  <tr>
                    <th className="p-2.5">Row</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">ID</th>
                    <th className="p-2.5">Name</th>
                    <th className="p-2.5">Nationality</th>
                    <th className="p-2.5">Camp & Room</th>
                    <th className="p-2.5">Grade</th>
                    <th className="p-2.5">Division / Cost Center</th>
                    <th className="p-2.5">Validation Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {excelParsedRows.map(row => (
                    <tr key={row.rowIdx} className={row.status === 'ERROR' ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                      <td className="p-2.5 font-mono text-slate-500">#{row.rowIdx}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.status === 'VALID' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {row.status}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono font-bold text-cyan-600">#{row.employeeId || 'N/A'}</td>
                      <td className="p-2.5 font-semibold text-slate-900">{row.employeeName || 'N/A'}</td>
                      <td className="p-2.5">{row.nationality}</td>
                      <td className="p-2.5 font-mono">{row.campNo} ({row.roomNo})</td>
                      <td className="p-2.5 font-bold text-[10px]">{row.roomGrade}</td>
                      <td className="p-2.5">{row.division} ({row.costCenter})</td>
                      <td className="p-2.5 font-medium">
                        {row.errors.length > 0 ? (
                          <span className="text-rose-600 font-semibold">{row.errors.join('; ')}</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">Ready for import</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t shrink-0">
              <span className="text-[11px] text-slate-500">
                Only valid rows without capacity or ID conflicts will be committed to the camp database.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowExcelImportModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={excelImportStats.valid === 0}
                  onClick={handleCommitExcelImport}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer"
                >
                  Confirm & Batch Import ({excelImportStats.valid} Occupants)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {showAddCampModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold">Add Building</h3>
              <button onClick={() => setShowAddCampModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={async (e) => {
              e.preventDefault();
              // Flat/room codes use the number in the camp code: CAMP-01 -> 1-01-01-NM, CAMP-12 -> 12-01-01-NM
              const codeDigits = (newCampForm.campNo.match(/\d+/) || [])[0];
              const campDigit = codeDigits ? String(parseInt(codeDigits, 10)) : String(camps.length + 1);
              const roomsPerFl = parseInt(newCampForm.roomsPerFlat, 10) || 3;

              const floorNumbers = newCampForm.floorConfigs.map(fc => Number(fc.floorNo));
              if (floorNumbers.some(n => !Number.isInteger(n) || n < 1 || n > 99)) { alert('Every floor needs a floor number between 1 and 99.'); return; }
              if (new Set(floorNumbers).size !== floorNumbers.length) { alert('Each floor number can only be used once.'); return; }
              const sortedConfigs = [...newCampForm.floorConfigs].sort((a, b) => Number(a.floorNo) - Number(b.floorNo));
              const startFl = Number(sortedConfigs[0].floorNo);

              const generatedFloors = sortedConfigs.map((fc) => {
                const actualFloorNo = Number(fc.floorNo);
                const floorStr = String(actualFloorNo).padStart(2, '0');
                const floorFlats = [];
                for (let fl = 1; fl <= fc.flatsCount; fl++) {
                  const flatStr = String(fl).padStart(2, '0');
                  const isNM = fl <= fc.nonManualFlats;
                  const flatGrade = isNM ? 'Non-Manual' : 'Manual';
                  const gradeInitial = isNM ? 'NM' : 'M';
                  const roomCapacity = isNM ? 2 : 3;
                  const flatRooms = [];
                  const roomLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
                  for (let r = 0; r < roomsPerFl; r++) {
                    flatRooms.push({
                      roomNo: `${campDigit}-${floorStr}-${flatStr}-${roomLetters[r] || `R${r + 1}`}`,
                      capacity: roomCapacity,
                      occupants: []
                    });
                  }
                  floorFlats.push({
                    flatNo: fl,
                    flatCode: `${campDigit}-${floorStr}-${flatStr}-${gradeInitial}`,
                    roomGrade: flatGrade,
                    rooms: flatRooms
                  });
                }
                return { floorNo: actualFloorNo, flats: floorFlats };
              });

              const payload = {
                campNo: newCampForm.campNo,
                campArea: newCampForm.campArea,
                campDigit,
                campStartDate: newCampForm.campStartDate,
                incharge1Name: newCampForm.incharge1Name,
                incharge1Contact: newCampForm.incharge1Contact,
                incharge2Name: newCampForm.incharge2Name,
                incharge2Contact: newCampForm.incharge2Contact,
                floors: generatedFloors
              };
              try {
                setIsSyncing(true);
                await apiFetch('camps', 'POST', payload);
                setShowAddCampModal(false);
                setSelectedCampId(newCampForm.campNo);
                setSelectedFloorNo(startFl);
                await syncCloudDatabase();
              } catch(err) { alert(err.message); } finally { setIsSyncing(false); }
            }} className="space-y-4">
              
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Camp Code</label>
                  <input type="text" required value={newCampForm.campNo} onChange={e => setNewCampForm({ ...newCampForm, campNo: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Area</label>
                  <input type="text" required value={newCampForm.campArea} onChange={e => setNewCampForm({ ...newCampForm, campArea: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Starting Floor #</label>
                  <input type="number" min="1" max="99" value={newCampForm.startingFloorNo} onChange={e => {
                    const start = parseInt(e.target.value, 10);
                    setNewCampForm(prev => ({
                      ...prev,
                      startingFloorNo: e.target.value,
                      floorConfigs: Number.isInteger(start) && start >= 1 ? prev.floorConfigs.map((f, i) => ({ ...f, floorNo: start + i })) : prev.floorConfigs
                    }));
                  }} className="w-full border rounded-xl px-3 py-2 font-bold text-cyan-700" title="Fills the floor numbers in order (e.g. 6 gives 6, 7, 8). You can still type any floor number in the list below, e.g. 5, 6, 9, 10." />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Total Floors</label>
                  <input type="number" min="1" max="20" value={newCampForm.floorsCount} onChange={e => handleFloorsCountChange(e.target.value)} className="w-full border rounded-xl px-3 py-2 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rooms per Flat (A, B, C, D...)</label>
                  <input type="number" min="1" max="8" value={newCampForm.roomsPerFlat} onChange={e => setNewCampForm({ ...newCampForm, roomsPerFlat: e.target.value })} className="w-full border rounded-xl px-3 py-2 font-bold" title="How many rooms each flat gets in this building. You can change it per flat later with Edit Camp." />
                </div>
              </div>

              {/* Incharge Row Addition */}
              <div className="p-3 bg-slate-50 border rounded-xl space-y-3">
                <div className="font-bold text-slate-800">Camp Incharge Details</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Incharge 1 Name *</label>
                    <input type="text" required placeholder="Name" value={newCampForm.incharge1Name} onChange={e => setNewCampForm({ ...newCampForm, incharge1Name: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Contact 1 *</label>
                    <input type="text" required placeholder="+965..." value={newCampForm.incharge1Contact} onChange={e => setNewCampForm({ ...newCampForm, incharge1Contact: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 font-mono" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Incharge 2 Name</label>
                    <input type="text" placeholder="Optional Name" value={newCampForm.incharge2Name} onChange={e => setNewCampForm({ ...newCampForm, incharge2Name: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Contact 2</label>
                    <input type="text" placeholder="Optional Contact" value={newCampForm.incharge2Contact} onChange={e => setNewCampForm({ ...newCampForm, incharge2Contact: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 font-mono" />
                  </div>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto border rounded-xl p-2 space-y-2">
                <div className="grid grid-cols-3 gap-2 px-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  <span>Floor No.</span>
                  <span>Total Flats</span>
                  <span>Non-Manual Flats <span className="normal-case font-normal text-slate-400">(rest are Manual)</span></span>
                </div>
                {newCampForm.floorConfigs.map((fc, index) => (
                  <div key={index} className="grid grid-cols-3 gap-2 items-center bg-slate-50 p-2 rounded">
                    <input type="number" min="1" max="99" value={fc.floorNo} onChange={e => {
                      const raw = e.target.value;
                      setNewCampForm(prev => ({
                        ...prev,
                        floorConfigs: prev.floorConfigs.map((f, i) => i === index ? { ...f, floorNo: raw === '' ? '' : parseInt(raw, 10) } : f)
                      }));
                    }} className="border bg-white rounded px-2 py-1 font-bold text-cyan-700" placeholder="Floor No." title="The real floor number in the building (e.g. 5, 6, 9, 10)" />
                    <input type="number" min="1" max="15" value={fc.flatsCount} onChange={e => {
                      const val = parseInt(e.target.value, 10) || 1;
                      setNewCampForm(prev => ({
                        ...prev,
                        floorConfigs: prev.floorConfigs.map((f, i) => i === index ? { ...f, flatsCount: val } : f)
                      }));
                    }} className="border bg-white rounded px-2 py-1" placeholder="Total Flats" title="Total flats on this floor" />
                    <input type="number" min="0" max={fc.flatsCount} value={fc.nonManualFlats} onChange={e => {
                      const val = parseInt(e.target.value, 10) || 0;
                      setNewCampForm(prev => ({
                        ...prev,
                        floorConfigs: prev.floorConfigs.map((f, i) => i === index ? { ...f, nonManualFlats: val } : f)
                      }));
                    }} className="border bg-white rounded px-2 py-1" placeholder="Non-Manual Flats" title="How many of the flats are Non-Manual (the rest are Manual)" />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddCampModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold">Create Building</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {manageOccupantModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold">Manage #{manageOccupantModal.employeeId} ({manageOccupantModal.employeeName})</h3>
              <button onClick={() => setManageOccupantModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {!manageOccupantModal.employeeStatus.startsWith('RTD') && (
                <>
                  <button onClick={() => { setEditingEmployeeModal({ ...manageOccupantModal, originalId: manageOccupantModal.employeeId }); setManageOccupantModal(null); }} className="p-2.5 bg-slate-800 text-white rounded-xl font-bold cursor-pointer">
                    Edit Employee Details
                  </button>
                  <button onClick={() => { handleOpenRelocateModal(manageOccupantModal); setManageOccupantModal(null); }} className="p-2.5 bg-cyan-600 text-white rounded-xl font-bold cursor-pointer">
                    Relocate / Shift Bed
                  </button>
                </>
              )}
              {manageOccupantModal.employeeStatus !== 'On Leave' && !manageOccupantModal.employeeStatus.startsWith('RTD') && (
                <button onClick={() => { setLeaveForm(f => ({ ...f, leftCampDate: '', stayedInCamp: false })); setShowLeaveModal(manageOccupantModal); }} className="p-2.5 bg-amber-500 text-white rounded-xl font-bold cursor-pointer">
                  Mark On Leave
                </button>
              )}
              {manageOccupantModal.employeeStatus === 'On Leave' && !manageOccupantModal.employeeStatus.startsWith('RTD') && (
                <button onClick={() => setShowReturnJobModal(manageOccupantModal)} className="p-2.5 bg-emerald-600 text-white rounded-xl font-bold cursor-pointer">
                  Return from Leave
                </button>
              )}
              <button onClick={() => setShowTransferRequestModal(manageOccupantModal)} className="p-2.5 bg-blue-600 text-white rounded-xl font-bold cursor-pointer">
                Change Cost Center
              </button>
              {!manageOccupantModal.employeeStatus.startsWith('RTD') && (
                <button onClick={() => setShowRtdModal(manageOccupantModal)} className="p-2.5 bg-rose-600 text-white rounded-xl font-bold cursor-pointer">
                  Process RTD Exit
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showLeaveModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleLeaveSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="text-base font-bold">Mark On Leave (#{showLeaveModal.employeeId})</h3>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Leave Start Date</label>
              <input type="date" required value={leaveForm.startDate} onChange={e => setLeaveForm({ ...leaveForm, startDate: e.target.value })} className="w-full border rounded-lg p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Leave End Date (expected return)</label>
              <input type="date" required value={leaveForm.expectedEndDate} onChange={e => setLeaveForm({ ...leaveForm, expectedEndDate: e.target.value })} className="w-full border rounded-lg p-2" />
            </div>
            <label className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 cursor-pointer">
              <input type="checkbox" checked={!!leaveForm.stayedInCamp} onChange={e => setLeaveForm({ ...leaveForm, stayedInCamp: e.target.checked, leftCampDate: e.target.checked ? '' : leaveForm.leftCampDate })} className="mt-0.5" />
              <span><strong className="text-slate-700">Stayed in camp during the leave</strong><br /><span className="text-slate-500">Leave is recorded, but he keeps living in his bed and stays "On Job". Nothing to return from.</span></span>
            </label>
            {!leaveForm.stayedInCamp && (
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Date he left the camp <span className="font-normal text-slate-400">(optional, if different from the leave start)</span></label>
                <input type="date" value={leaveForm.leftCampDate || ''} max={leaveForm.expectedEndDate} onChange={e => setLeaveForm({ ...leaveForm, leftCampDate: e.target.value })} className="w-full border rounded-lg p-2" />
                <div className="text-[11px] text-slate-500 mt-1">Example: leave starts 15 Dec but he left the camp on 13 Dec. The bed stays reserved for him and billing continues.</div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowLeaveModal(null)} className="px-4 py-2 bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-amber-500 text-white rounded-lg font-bold">Confirm Leave</button>
            </div>
          </form>
        </div>
      )}

      {showReturnJobModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleReturnJobSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="text-base font-bold">Return to Job (#{showReturnJobModal.employeeId})</h3>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Actual Return Date</label>
              <input type="date" required value={returnJobForm.actualReturnDate} onChange={e => setReturnJobForm({ ...returnJobForm, actualReturnDate: e.target.value })} className="w-full border rounded-lg p-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReturnJobModal(null)} className="px-4 py-2 bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-bold">Confirm Return</button>
            </div>
          </form>
        </div>
      )}

      {/* RTD Modal With Reason TextBox */}
      {showRtdModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleRtdSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="text-base font-bold">{rtdForm.rtdType === 'Others' ? 'Process Camp Exit' : 'Process RTD Exit'} (#{showRtdModal.employeeId})</h3>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">RTD Type</label>
              <select value={rtdForm.rtdType} onChange={e => setRtdForm({ ...rtdForm, rtdType: e.target.value })} className="w-full border rounded-lg p-2 font-bold">
                <option value="Resigned">Resigned</option>
                <option value="Terminated">Terminated</option>
                <option value="Dismissed">Dismissed</option>
                <option value="Others">Others (left camp on his own, no RTD)</option>
              </select>
              {rtdForm.rtdType === 'Others' && (
                <p className="mt-1 text-[11px] text-slate-500">Use this when the employee voluntarily leaves the camp and moves out on his own. The bed is released and the exit is recorded in the vacated log.</p>
              )}
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">{rtdForm.rtdType === 'Others' ? 'Exit Date (date he left the camp)' : 'RTD Date'}</label>
              <input type="date" required value={rtdForm.rtdDate} onChange={e => setRtdForm({ ...rtdForm, rtdDate: e.target.value })} className="w-full border rounded-lg p-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Reason / Remarks</label>
              <input type="text" placeholder={rtdForm.rtdType === 'Others' ? 'e.g. Moved to own accommodation' : 'Enter reason for RTD...'} required value={rtdForm.reason} onChange={e => setRtdForm({ ...rtdForm, reason: e.target.value })} className="w-full border rounded-lg p-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowRtdModal(null)} className="px-4 py-2 bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-rose-600 text-white rounded-lg font-bold">{rtdForm.rtdType === 'Others' ? 'Confirm Exit' : 'Confirm RTD'}</button>
            </div>
          </form>
        </div>
      )}

      {showTransferRequestModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCostCenterTransferRequest} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="text-base font-bold">Transfer Cost Center (#{showTransferRequestModal.employeeId})</h3>
            <select value={transferRequestForm.toCostCenter} onChange={e => setTransferRequestForm({ ...transferRequestForm, toCostCenter: e.target.value })} className="w-full border rounded-lg p-2 font-bold font-mono">
              {costCenters.map(cc => <option key={cc.id} value={cc.code}>{cc.code} — {cc.name}</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTransferRequestModal(null)} className="px-4 py-2 bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-cyan-600 text-white rounded-lg font-bold">Submit</button>
            </div>
          </form>
        </div>
      )}

      {editUserForm && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveUserEdit} className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-3.5 shadow-2xl text-xs">
            <h3 className="text-base font-bold">Edit User Account</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="font-semibold text-slate-600">Staff ID</span>
                <input type="text" required value={editUserForm.staffId} onChange={e => setEditUserForm({ ...editUserForm, staffId: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1" /></label>
              <label className="block"><span className="font-semibold text-slate-600">Full Name</span>
                <input type="text" required value={editUserForm.name} onChange={e => setEditUserForm({ ...editUserForm, name: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1" /></label>
              <label className="block"><span className="font-semibold text-slate-600">Email</span>
                <input type="email" required value={editUserForm.email} onChange={e => setEditUserForm({ ...editUserForm, email: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1" /></label>
              <label className="block"><span className="font-semibold text-slate-600">Job title</span>
                <input type="text" value={editUserForm.title} onChange={e => setEditUserForm({ ...editUserForm, title: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1" /></label>
              <label className="block"><span className="font-semibold text-slate-600">Role</span>
                <select value={editUserForm.role} onChange={e => setEditUserForm({ ...editUserForm, role: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1 font-bold">
                  <option value="CAMP_EDITOR">Camp Editor</option>
                  <option value="AUDITOR">Auditor</option>
                  <option value="SUPER_ADMIN">Super Admin</option>
                </select></label>
              <label className="block"><span className="font-semibold text-slate-600">Camp scope</span>
                <select value={editUserForm.campScope} onChange={e => setEditUserForm({ ...editUserForm, campScope: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1 font-bold">
                  <option value="ALL">ALL</option>
                  {camps.map(c => <option key={c.id} value={c.campNo}>{c.campNo}</option>)}
                </select></label>
              <label className="block"><span className="font-semibold text-slate-600">Status</span>
                <select value={editUserForm.status} onChange={e => setEditUserForm({ ...editUserForm, status: e.target.value })} className="w-full border rounded-xl px-3 py-2 mt-1 font-bold">
                  <option value="Active">Active</option>
                  <option value="Suspended">Suspended</option>
                </select></label>
            </div>
            <div className="text-[11px] text-slate-500">Password is changed with "Reset Password". Your own account cannot be suspended or demoted here.</div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditUserForm(null)} className="px-4 py-2 bg-slate-100 rounded-xl">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold">Save changes</button>
            </div>
          </form>
        </div>
      )}

      {showAddUserModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateUser} className="bg-white border rounded-2xl max-w-lg w-full p-6 space-y-3.5 shadow-2xl text-xs">
            <h3 className="text-base font-bold">Add System User</h3>
            <div className="grid grid-cols-2 gap-3">
              <input type="text" required placeholder="Staff ID (EDT-025)" value={newUserForm.staffId} onChange={e => setNewUserForm({ ...newUserForm, staffId: e.target.value })} className="border rounded-xl px-3 py-2" />
              <input type="text" required placeholder="Full Name" value={newUserForm.name} onChange={e => setNewUserForm({ ...newUserForm, name: e.target.value })} className="border rounded-xl px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="email" required placeholder="Email" value={newUserForm.email} onChange={e => setNewUserForm({ ...newUserForm, email: e.target.value })} className="border rounded-xl px-3 py-2" />
              <select value={newUserForm.role} onChange={e => setNewUserForm({ ...newUserForm, role: e.target.value })} className="border rounded-xl px-3 py-2 font-bold">
                <option value="CAMP_EDITOR">Camp Editor</option>
                <option value="AUDITOR">Auditor</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
            </div>
            <input type="password" required placeholder="Initial Password" value={newUserForm.password} onChange={e => setNewUserForm({ ...newUserForm, password: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddUserModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold">Create User</button>
            </div>
          </form>
        </div>
      )}

      {showResetPasswordModal && targetUserForReset && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleExecutePasswordReset} className="bg-white border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <h3 className="text-base font-bold">Reset Password for {targetUserForReset.name}</h3>
            <input type="password" required placeholder="New Password" value={newPasswordValue} onChange={e => setNewPasswordValue(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
            <input type="password" required placeholder="Confirm Password" value={confirmPasswordValue} onChange={e => setConfirmPasswordValue(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowResetPasswordModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold">Update Password</button>
            </div>
          </form>
        </div>
      )}

      {/* Decommission Lockout Modal */}
      {decommissionLockoutModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-rose-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center gap-3 text-rose-700">
              <AlertTriangle className="w-8 h-8 text-rose-600 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-slate-900">Decommissioning Blocked</h3>
                <p className="text-rose-600">Facility {decommissionLockoutModal.camp.campNo} still has {decommissionLockoutModal.occupants.length} active occupants.</p>
              </div>
            </div>
            <p className="text-slate-600">Relocate or check out all residents before archiving this facility.</p>
            <div className="flex justify-end pt-2">
              <button onClick={() => setDecommissionLockoutModal(null)} className="px-5 py-2 bg-slate-900 text-white rounded-xl font-bold cursor-pointer">
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}