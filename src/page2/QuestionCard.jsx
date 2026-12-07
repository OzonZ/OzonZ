import { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Heart, Send, Sparkles } from 'lucide-react';
import {
  SECRET_DISCLAIMER,
  SECRET_QUESTIONS,
  submitSecretAnswers,
} from '../lib/answers';

export default function QuestionCard({ onInteractPulse, onCompleteChime }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({ q1: '', q2: '', q3: '', q4: '', q5: '', name: '' });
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

  const handleNext = () => {
    if (!currentValue.trim()) {
      setErrorMsg('Please write or pick a quick answer first ✨');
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
      setErrorMsg('Please fill in this question before sending ✨');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await submitSecretAnswers(answers);
      setSubmitted(true);
      onCompleteChime?.();
    } catch {
      setErrorMsg('Could not save right now — please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setAnswers({ q1: '', q2: '', q3: '', q4: '', q5: '', name: '' });
    setStep(0);
    setSubmitted(false);
    setErrorMsg('');
  };

  if (minimized) {
    return (
      <button
        type="button"
        className="vn-reopen-btn"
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
    <div
      className="vn-qa-shell"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="vn-qa-card">
        {/* Playful AI disclaimer badge */}
        <div className="vn-qa-badge">
          <Sparkles size={12} />
          <span>{SECRET_DISCLAIMER}</span>
        </div>

        {submitted ? (
          <div className="vn-qa-done">
            <div className="vn-qa-done-icon">
              <CheckCircle2 size={34} />
            </div>
            <h2 className="vn-qa-done-title">Secret Sealed</h2>
            <p className="vn-qa-done-text">
              Thank you for answering honestly. Don&apos;t worry — Master still doesn&apos;t know...
              probably 🤫
            </p>
            <div className="vn-qa-done-actions">
              <button
                type="button"
                className="vn-qa-btn vn-qa-btn--primary"
                onClick={() => setMinimized(true)}
              >
                <Heart size={14} />
                <span>Just Listen &amp; Vibe</span>
              </button>
              <button
                type="button"
                className="vn-qa-btn"
                onClick={handleReset}
              >
                Answer Again
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="vn-qa-form">
            {/* Step progress indicator */}
            <div className="vn-qa-progress-row">
              <span className="vn-qa-step-label">
                QUESTION {current.number} / 0{SECRET_QUESTIONS.length}
              </span>
              <div className="vn-qa-dots" role="tablist" aria-label="Question steps">
                {SECRET_QUESTIONS.map((q, idx) => {
                  const filled = Boolean((answers[q.id] || '').trim());
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`vn-qa-dot ${idx === step ? 'active' : ''} ${filled ? 'filled' : ''}`}
                      onClick={() => {
                        setErrorMsg('');
                        setStep(idx);
                      }}
                      aria-label={`Go to question ${idx + 1}`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="vn-qa-progress-bar">
              <div
                className="vn-qa-progress-fill"
                style={{ width: `${((step + 1) / SECRET_QUESTIONS.length) * 100}%` }}
              />
            </div>

            {/* Active Question */}
            <div className="vn-qa-body">
              <label htmlFor={`secret-${current.id}`} className="vn-qa-question">
                <span className="vn-qa-qnum">{step + 1}.</span> {current.text}
              </label>

              {current.type === 'choice-or-text' && (
                <div className="vn-qa-choices">
                  {current.choices.map((choice) => {
                    const selected = currentValue === choice;
                    return (
                      <button
                        key={choice}
                        type="button"
                        className={`vn-qa-chip ${selected ? 'selected' : ''}`}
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

              {current.type === 'choice-or-text' ? (
                <input
                  id={`secret-${current.id}`}
                  name={`secret-${current.id}`}
                  type="text"
                  className="vn-qa-input"
                  value={currentValue}
                  onChange={(e) => updateAnswer(current.id, e.target.value)}
                  placeholder={current.placeholder}
                  maxLength={500}
                />
              ) : (
                <textarea
                  id={`secret-${current.id}`}
                  name={`secret-${current.id}`}
                  className="vn-qa-textarea"
                  rows={4}
                  value={currentValue}
                  onChange={(e) => updateAnswer(current.id, e.target.value)}
                  placeholder={current.placeholder}
                  maxLength={2000}
                />
              )}

              {isLast && (
                <div className="vn-qa-name-wrap">
                  <label htmlFor="secret-name" className="vn-qa-name-label">
                    Your name or nickname (optional)
                  </label>
                  <input
                    id="secret-name"
                    name="secret-name"
                    type="text"
                    className="vn-qa-input"
                    value={answers.name}
                    onChange={(e) => updateAnswer('name', e.target.value)}
                    placeholder="Leave blank to stay anonymous"
                    maxLength={80}
                  />
                </div>
              )}

              {errorMsg && (
                <div className="vn-qa-error" role="alert">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Footer Controls */}
            <div className="vn-qa-footer">
              <button
                type="button"
                className="vn-qa-btn"
                onClick={handleBack}
                disabled={step === 0}
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>

              <span className="vn-qa-count">
                {answeredCount}/{SECRET_QUESTIONS.length} answered
              </span>

              {isLast ? (
                <button
                  type="submit"
                  className="vn-qa-btn vn-qa-btn--submit"
                  disabled={submitting}
                >
                  <Send size={14} />
                  <span>{submitting ? 'Sending...' : 'Send Secret'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="vn-qa-btn vn-qa-btn--primary"
                  onClick={handleNext}
                >
                  <span>Next</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
