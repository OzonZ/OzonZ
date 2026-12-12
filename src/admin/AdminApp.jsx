import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  Download,
  ExternalLink,
  Heart,
  Lock,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  SECRET_DISCLAIMER,
  SECRET_QUESTIONS,
  deleteSecretAnswer,
  fetchSecretAnswers,
  subscribeSecretAnswers,
} from '../lib/answers';
import {
  deleteSorryDevice,
  fetchSorryDevices,
  subscribeSorryDevices,
} from '../lib/sorryTracker';
import { POSES } from '../sorry/shopData';
import './admin.css';

const ADMIN_PASSCODE = (import.meta.env.VITE_ADMIN_PASSCODE || 'ozonz').trim();
const SESSION_KEY = 'ozonz_admin_unlocked_v1';

function formatTime(iso) {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export default function AdminApp() {
  const [unlocked, setUnlocked] = useState(
    () => window.sessionStorage.getItem(SESSION_KEY) === '1'
  );
  const [passInput, setPassInput] = useState('');
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState('answers'); // answers | devices
  const [state, setState] = useState({
    items: [],
    loading: true,
    cloudConfigured: true,
    cloudConnected: false,
    cloudError: null,
  });
  const [deviceState, setDeviceState] = useState({
    items: [],
    loading: true,
    error: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    if (!unlocked) return undefined;
    const unsubAnswers = subscribeSecretAnswers((next) => {
      setState(next);
    });
    const unsubDevices = subscribeSorryDevices((next) => {
      setDeviceState(next);
    });
    return () => {
      unsubAnswers();
      unsubDevices();
    };
  }, [unlocked]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.items;
    return state.items.filter((item) => {
      const hay = `${item.name} ${item.q1} ${item.q2} ${item.q3} ${item.q4} ${item.q5 || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [search, state.items]);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return deviceState.items;
    return deviceState.items.filter((d) => {
      const ownedNames = (d.ownedPoses || [])
        .map((id) => POSES.find((p) => p.id === id)?.name || id)
        .join(' ');
      const hay = `${d.deviceLabel} ${d.deviceId} ${d.screenSize} ${ownedNames}`.toLowerCase();
      return hay.includes(q);
    });
  }, [search, deviceState.items]);

  const handleUnlock = (e) => {
    e.preventDefault();
    if (passInput.trim() === ADMIN_PASSCODE) {
      window.sessionStorage.setItem(SESSION_KEY, '1');
      setUnlocked(true);
      setPassInput('');
      setAuthError('');
    } else {
      setAuthError('Incorrect passcode');
    }
  };

  const handleLock = () => {
    window.sessionStorage.removeItem(SESSION_KEY);
    setUnlocked(false);
    setConfirmDeleteId(null);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [items, devices] = await Promise.all([fetchSecretAnswers(), fetchSorryDevices()]);
      setState({
        items,
        loading: false,
        cloudConfigured: true,
        cloudConnected: true,
        cloudError: null,
      });
      setDeviceState({ items: devices, loading: false, error: null });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        cloudConnected: false,
        cloudError: err?.message || 'Failed to fetch data from Firebase',
      }));
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = async (item) => {
    try {
      await deleteSecretAnswer(item);
      setConfirmDeleteId(null);
    } catch (err) {
      console.warn('Delete failed:', err);
    }
  };

  const handleDeleteDevice = async (dev) => {
    try {
      await deleteSorryDevice(dev);
      setConfirmDeleteId(null);
    } catch (err) {
      console.warn('Delete device failed:', err);
    }
  };

  const handleExportJson = () => {
    const isDevices = activeTab === 'devices';
    const data = isDevices ? deviceState.items : state.items;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ozonz-${isDevices ? 'sorry-devices' : 'secret-answers'}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!unlocked) {
    return (
      <div className="adm-gate">
        <form className="adm-gate-card" onSubmit={handleUnlock}>
          <div className="adm-gate-icon">
            <Lock size={26} />
          </div>
          <div className="adm-gate-kicker">MASTER ACCESS</div>
          <h1 className="adm-gate-title">Secret Answers Admin</h1>
          <p className="adm-gate-sub">Enter passcode to read all submitted responses.</p>

          <label htmlFor="adminPasscode" className="adm-sr-only">
            Admin passcode
          </label>
          <input
            id="adminPasscode"
            name="adminPasscode"
            type="password"
            autoComplete="current-password"
            className="adm-input"
            value={passInput}
            onChange={(e) => {
              setPassInput(e.target.value);
              setAuthError('');
            }}
            placeholder="Passcode..."
            autoFocus
          />

          {authError && (
            <div className="adm-error" role="alert">
              {authError}
            </div>
          )}

          <button type="submit" className="adm-btn adm-btn--primary adm-btn--full">
            <Unlock size={15} />
            <span>Unlock Answers</span>
          </button>

          <a className="adm-back-link" href="./page2.html">
            ← Back to Question Page
          </a>
        </form>
      </div>
    );
  }

  return (
    <div className="adm-shell">
      <header className="adm-header">
        <div className="adm-header-left">
          <div className="adm-kicker">OZONZ · MASTER INBOX</div>
          <h1 className="adm-title">Secret Answers</h1>
          <p className="adm-subtitle">&ldquo;{SECRET_DISCLAIMER}&rdquo;</p>
        </div>

        <div className="adm-header-actions">
          <span
            className={`adm-status-pill ${
              state.cloudConnected
                ? 'is-cloud'
                : state.cloudError
                  ? 'is-warn'
                  : 'is-local'
            }`}
          >
            {state.cloudConnected ? (
              <>
                <Cloud size={13} />
                <span>Firebase Live</span>
              </>
            ) : state.cloudError ? (
              <>
                <AlertTriangle size={13} />
                <span>Firebase Error</span>
              </>
            ) : (
              <>
                <Cloud size={13} />
                <span>Connecting...</span>
              </>
            )}
          </span>

          <button
            type="button"
            className="adm-btn"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={14} />
            <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          <a className="adm-btn" href="./sorry.html">
            <ExternalLink size={14} />
            <span>Sorry Page</span>
          </a>

          <a className="adm-btn" href="./page2.html">
            <ExternalLink size={14} />
            <span>Question Page</span>
          </a>

          <button
            type="button"
            className="adm-btn"
            onClick={handleExportJson}
            disabled={(activeTab === 'devices' ? deviceState.items.length : state.items.length) === 0}
          >
            <Download size={14} />
            <span>Export JSON</span>
          </button>

          <button type="button" className="adm-btn adm-btn--danger" onClick={handleLock}>
            <Lock size={14} />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <nav className="adm-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'answers'}
          className={`adm-tab ${activeTab === 'answers' ? 'is-active' : ''}`}
          onClick={() => {
            setActiveTab('answers');
            setSearch('');
            setConfirmDeleteId(null);
          }}
        >
          <Heart size={14} />
          <span>Secret Answers ({state.items.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'devices'}
          className={`adm-tab ${activeTab === 'devices' ? 'is-active' : ''}`}
          onClick={() => {
            setActiveTab('devices');
            setSearch('');
            setConfirmDeleteId(null);
          }}
        >
          <Smartphone size={14} />
          <span>Non Clicker Devices ({deviceState.items.length})</span>
        </button>
      </nav>

      {(state.cloudError || (activeTab === 'devices' && deviceState.error)) && (
        <div className="adm-banner" role="alert">
          <AlertTriangle size={16} />
          <div>
            <strong>Firestore read failed:</strong>{' '}
            {activeTab === 'devices' ? deviceState.error || state.cloudError : state.cloudError}.
            Make sure your updated <code>firestore.rules</code> is published in Firebase Console.
          </div>
        </div>
      )}

      <section className="adm-toolbar">
        {activeTab === 'answers' ? (
          <div className="adm-stats">
            <div className="adm-stat">
              <span className="adm-stat-label">Total Answers</span>
              <span className="adm-stat-value">{state.items.length}</span>
            </div>
            <div className="adm-stat">
              <span className="adm-stat-label">Latest Submission</span>
              <span className="adm-stat-value adm-stat-value--sm">
                {state.items[0] ? formatTime(state.items[0].createdAtIso) : '—'}
              </span>
            </div>
          </div>
        ) : (
          <div className="adm-stats">
            <div className="adm-stat">
              <span className="adm-stat-label">Tracked Devices</span>
              <span className="adm-stat-value">{deviceState.items.length}</span>
            </div>
            <div className="adm-stat">
              <span className="adm-stat-label">Total Hits All Devices</span>
              <span className="adm-stat-value">
                {deviceState.items.reduce((sum, d) => sum + (d.totalHits || 0), 0).toLocaleString()}
              </span>
            </div>
            <div className="adm-stat">
              <span className="adm-stat-label">Latest Active</span>
              <span className="adm-stat-value adm-stat-value--sm">
                {deviceState.items[0] ? formatTime(deviceState.items[0].lastUpdatedIso) : '—'}
              </span>
            </div>
          </div>
        )}

        <div className="adm-search-wrap">
          <Search size={15} className="adm-search-icon" />
          <label htmlFor="adminSearch" className="adm-sr-only">
            {activeTab === 'devices' ? 'Search devices or modes' : 'Search answers'}
          </label>
          <input
            id="adminSearch"
            name="adminSearch"
            type="search"
            className="adm-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'devices' ? 'ค้นหาเครื่อง หรือ โหมด...' : 'Search answers...'
            }
          />
        </div>
      </section>

      <main className="adm-list">
        {activeTab === 'devices' ? (
          deviceState.loading && deviceState.items.length === 0 ? (
            <div className="adm-empty">
              <Cloud size={26} />
              <h2>Loading device stats from Firebase...</h2>
              <p>Connecting to online database.</p>
            </div>
          ) : filteredDevices.length === 0 ? (
            <div className="adm-empty">
              <Smartphone size={28} />
              <h2>{deviceState.items.length === 0 ? 'ยังไม่มีข้อมูลเครื่องที่เข้ามาเล่น' : 'ไม่พบเครื่องที่ค้นหา'}</h2>
              <p>
                {deviceState.items.length === 0
                  ? 'เมื่อมีคนกด Non หรือปลดล็อกโหมดในหน้า sorry.html ข้อมูลจะขึ้นที่นี่แบบเรียลไทม์'
                  : 'ลองล้างคำค้นหาดูอีกครั้ง'}
              </p>
            </div>
          ) : (
            filteredDevices.map((dev, idx) => {
              const num = deviceState.items.length - idx;
              const confirming = confirmDeleteId === dev.id;
              const pc = dev.partCounts || {};
              const armHits = (pc.armL || 0) + (pc.armR || 0);
              const legHits = (pc.legL || 0) + (pc.legR || 0);
              return (
                <article key={dev.id} className="adm-card">
                  <div className="adm-card-head">
                    <div className="adm-card-meta">
                      <span className="adm-card-index">#{String(num).padStart(2, '0')}</span>
                      <span className="adm-card-author">{dev.deviceLabel}</span>
                      <span className="adm-source-tag cloud">Lv.{dev.affectionLevel}/100</span>
                      {dev.screenSize && (
                        <span className="adm-device-dim">{dev.screenSize}</span>
                      )}
                    </div>

                    <div className="adm-card-right">
                      <span className="adm-card-time">{formatTime(dev.lastUpdatedIso)}</span>
                      {confirming ? (
                        <div className="adm-confirm-row">
                          <button
                            type="button"
                            className="adm-mini-btn adm-mini-btn--danger"
                            onClick={() => handleDeleteDevice(dev)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="adm-mini-btn"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="adm-icon-btn"
                          onClick={() => setConfirmDeleteId(dev.id)}
                          aria-label={`Delete device ${num}`}
                          title="Delete device log"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="adm-dev-summary">
                    <span>รหัสเครื่อง: <code>{dev.deviceId}</code></span>
                    <span>กดทั้งหมด: <strong>{(dev.totalHits || 0).toLocaleString()}</strong> ครั้ง</span>
                    <span>คะแนนความชอบ: <strong>{(dev.score || 0).toLocaleString()}</strong></span>
                    <span>อัปเกรดมือตบ: <strong>Lv.{dev.tapLevel}</strong></span>
                  </div>

                  <div className="adm-dev-section-label">
                    รูปแบบที่ปลดล็อกได้ ({(dev.ownedPoses || []).length}/{POSES.length}) &amp; จำนวนครั้งที่กด
                  </div>
                  <div className="adm-mode-grid">
                    {POSES.map((pose) => {
                      const unlockedMode = (dev.ownedPoses || []).includes(pose.id);
                      const count = (dev.poseCounts && dev.poseCounts[pose.id]) || 0;
                      const isCurrent = dev.activePose === pose.id;
                      return (
                        <div
                          key={pose.id}
                          className={`adm-mode-chip ${unlockedMode ? 'is-unlocked' : 'is-locked'} ${isCurrent ? 'is-current' : ''}`}
                        >
                          <span className="adm-mode-ico">{pose.emoji}</span>
                          <span className="adm-mode-name">{pose.name}</span>
                          <span className="adm-mode-count">
                            {unlockedMode ? `${count.toLocaleString()} ครั้ง` : 'ยังไม่ปลด'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="adm-dev-parts">
                    <span>ส่วนที่โดนกด:</span>
                    <span>หัว <strong>{pc.head || 0}</strong></span>
                    <span>ตัว <strong>{pc.body || 0}</strong></span>
                    <span>แขน <strong>{armHits}</strong></span>
                    <span>ขา <strong>{legHits}</strong></span>
                  </div>
                </article>
              );
            })
          )
        ) : state.loading && state.items.length === 0 ? (
          <div className="adm-empty">
            <Cloud size={26} />
            <h2>Loading answers from Firebase...</h2>
            <p>Connecting to online database.</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="adm-empty">
            <Heart size={28} />
            <h2>{state.items.length === 0 ? 'No answers yet' : 'No matching answers'}</h2>
            <p>
              {state.items.length === 0
                ? 'Answers submitted on page2.html will appear here automatically in real time.'
                : 'Try clearing your search filter.'}
            </p>
          </div>
        ) : (
          filteredItems.map((item, idx) => {
            const num = state.items.length - idx;
            const confirming = confirmDeleteId === item.id;
            return (
              <article key={item.id || item.createdAtIso} className="adm-card">
                <div className="adm-card-head">
                  <div className="adm-card-meta">
                    <span className="adm-card-index">#{String(num).padStart(2, '0')}</span>
                    <span className="adm-card-author">
                      {item.name ? item.name : `Secret Response #${num}`}
                    </span>
                    <span className={`adm-source-tag ${item.source === 'cloud' ? 'cloud' : 'local'}`}>
                      {item.source === 'cloud' ? 'Cloud' : 'Local'}
                    </span>
                  </div>

                  <div className="adm-card-right">
                    <span className="adm-card-time">{formatTime(item.createdAtIso)}</span>
                    {confirming ? (
                      <div className="adm-confirm-row">
                        <button
                          type="button"
                          className="adm-mini-btn adm-mini-btn--danger"
                          onClick={() => handleDelete(item)}
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          className="adm-mini-btn"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="adm-icon-btn"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label={`Delete response ${num}`}
                        title="Delete response"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="adm-qa-grid">
                  {SECRET_QUESTIONS.map((q) => (
                    <div key={q.id} className={`adm-qa-item ${q.id === 'q5' ? 'adm-qa-item--finale' : ''}`}>
                      <div className="adm-qa-q">
                        <span className="adm-qa-num">{q.number}</span>
                        <span>{q.text}</span>
                      </div>
                      <div className="adm-qa-a">
                        {item[q.id] || <span className="adm-qa-blank">(empty)</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })
        )}
      </main>
    </div>
  );
}

