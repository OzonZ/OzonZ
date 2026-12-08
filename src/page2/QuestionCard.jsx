import { useState } from 'react';
import { ArrowRight, CheckCircle2, Heart, Sparkles } from 'lucide-react';
import {
  SECRET_DISCLAIMER,
  SECRET_QUESTIONS,
  submitSecretAnswers,
} from '../lib/answers';

export default function QuestionCard({ onInteractPulse, onCompleteChime }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({ q1: '', q2: '', q3: '', q4: '', q5: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [minimized, setMinimized] = useState(false);

  const current = SECRET_QUESTIONS[step];
  const isLast = step === SECRET_QUESTIONS.length - 1;
  const currentValue = answers[current.id] || '';
  const answeredCount = SECRET_QUESTIONS.filter((q) => (answers[q.id] || '').trim().length > 0).length;

  const updateAnswer = (field, value) => {
    setErrorMsg('');
    setAnswers((prev) => ({ ...prev, [field]: value }));
  };

  const handleNext = (e) => {
    e?.preventDefault();
    if (!currentValue.trim()) {
      setErrorMsg('Please write or choose a quick answer first ✨');
      return;
    }
    setErrorMsg('');
    onInteractPulse?.(step);
    setStep((s) => Math.min(SECRET_QUESTIONS.length - 1, s + 1));
  };

  const handleBack = () => {
    setErrorMsg('');
    setStep((s) => Math.max(0, s - 1));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const missingIdx = SECRET_QUESTIONS.findIndex((q) => !(answers[q.id] || '').trim());
    if (missingIdx !== -1) {
      setStep(missingIdx);
      setErrorMsg('Please answer this question before sending ✨');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await submitSecretAnswers(answers);
      setSubmitted(true);
      onCompleteChime?.();
    } catch (err) {
      console.error('Firebase submit failed:', err);
      setErrorMsg('Could not send online right now — please check your internet and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setAnswers({ q1: '', q2: '', q3: '', q4: '', q5: '' });
    setStep(0);
    setSubmitted(false);
    setErrorMsg('');
  };

  if (minimized) {
    return (
      <button
        type="button"
        className="pf-reopen-btn"
        onClick={(e) => {
          e.stopPropagation();
          setMinimized(false);
        }}
      >
        <Sparkles size={14} />
        <span>Open Secret Questions</span>
      </button>
    );
  }

  return (
    <main className="pf-qa-shell" onPointerDown={(e) => e.stopPropagation()}>
      <section className="pf-glass-card">
        {/* Whisper-light disclaimer */}
        <div className="pf-badge-wrap">
          <div className="pf-shimmer-badge">
            <span className="pf-badge-dot" aria-hidden="true" />
            <span>{SECRET_DISCLAIMER}</span>
          </div>
        </div>

        {submitted ? (
          <div className="pf-done">
            <div className="pf-done-icon">
              <CheckCircle2 size={36} />
            </div>
            <h1 className="pf-done-title">Secret Sealed</h1>
            <p className="pf-done-text">
              Thank you for answering from the heart. Don&apos;t worry — Master still doesn&apos;t
              know... probably 🤫
            </p>
            <div className="pf-done-actions">
              <button
                type="button"
                className="pf-hot-btn"
                onClick={() => setMinimized(true)}
              >
                <span>Just Listen &amp; Vibe</span>
                <Heart size={15} fill="currentColor" />
              </button>
              <button type="button" className="pf-ghost-btn pf-ghost-btn--bordered" onClick={handleReset}>
                Answer Again
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="pf-form">
            {/* Step Progress & Sakura Dots */}
            <div className="pf-progress">
              <span className="pf-step-label">
                QUESTION {current.number} / 0{SECRET_QUESTIONS.length}
              </span>
              <nav className="pf-petals" aria-label="Question steps">
                {SECRET_QUESTIONS.map((q, idx) => {
                  const filled = Boolean((answers[q.id] || '').trim());
                  const isActive = idx === step;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`pf-petal ${isActive ? 'is-active' : ''} ${filled ? 'is-filled' : ''}`}
                      onClick={() => {
                        setErrorMsg('');
                        setStep(idx);
                      }}
                      aria-current={isActive ? 'step' : undefined}
                      aria-label={`Go to question ${idx + 1}`}
                    />
                  );
                })}
              </nav>
            </div>

            {/* Editorial Serif Heading */}
            <h1 className="pf-question-heading">
              <label htmlFor={`secret-${current.id}`} className="pf-question">
                {step + 1}. {current.text}
              </label>
            </h1>

            {/* Quick-Pick Rose Glass Chips (Q2 & Q5) */}
            {current.type === 'choice-or-text' && (
              <div className="pf-chips" role="radiogroup" aria-label="Quick pick answers">
                {current.choices.map((choice) => {
                  const selected = currentValue === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`pf-chip ${selected ? 'is-selected' : ''}`}
                      onClick={() => {
                        updateAnswer(current.id, choice);
                        onInteractPulse?.(step + 2);
                      }}
                    >
                      {choice}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Velvet Rose-Glass Input / Textarea (No name field) */}
            {current.type === 'choice-or-text' ? (
              <input
                id={`secret-${current.id}`}
                name={`secret-${current.id}`}
                type="text"
                className="pf-input"
                value={currentValue}
                onChange={(e) => updateAnswer(current.id, e.target.value)}
                placeholder={current.placeholder}
                maxLength={1000}
              />
            ) : (
              <textarea
                id={`secret-${current.id}`}
                name={`secret-${current.id}`}
                className="pf-textarea"
                rows={4}
                value={currentValue}
                onChange={(e) => updateAnswer(current.id, e.target.value)}
                placeholder={current.placeholder}
                maxLength={2000}
              />
            )}

            {errorMsg && (
              <div className="pf-error" role="alert">
                {errorMsg}
              </div>
            )}

            {/* Footer Controls */}
            <footer className="pf-footer">
              <button
                type="button"
                className="pf-ghost-btn"
                onClick={handleBack}
                disabled={step === 0}
              >
                Back
              </button>

              <span className="pf-counter">
                {answeredCount}/{SECRET_QUESTIONS.length} answered
              </span>

              {isLast ? (
                <button key="submit-btn" type="submit" className="pf-hot-btn" disabled={submitting}>
                  <span>{submitting ? 'Sending...' : 'Send Secret'}</span>
                  <Heart size={15} fill="currentColor" />
                </button>
              ) : (
                <button key="next-btn" type="button" className="pf-hot-btn" onClick={handleNext}>
                  <span>Next</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </footer>
          </form>
        )}
      </section>
    </main>
  );
}
