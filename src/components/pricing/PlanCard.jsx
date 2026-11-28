import Button from '../Button.jsx'

// Prices are always written in US style ($4.99) because the currency is USD.
function formatMoney(amount, currency) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)
}

// One plan column. `plan` comes from the API, `content` is the translated text.
export default function PlanCard({
  plan,
  billing,
  content,
  onSelect,
  dividerSrc,
  isCurrentPlan = false,
  currentPlanLabel = 'Current plan',
  hasActivePaidPlan = false,
}) {
  const text = content.plans[plan.id]
  const effectiveBilling = plan.id === 'plus' ? 'yearly' : billing
  const amount = plan.price[effectiveBilling]
  const isFree = plan.price.monthly === 0 && plan.price.yearly === 0
  const isSelectable = typeof onSelect === 'function'
  const nameId = `plan-${plan.id}-name`
  const featureItems = Array.isArray(text.features)
    ? text.features.map((item, index) => ({
        key: `${plan.id}-feature-${index}`,
        label: item.label,
        supported: item.supported !== false,
      }))
    : Object.entries(plan.limits)
        .filter(([key]) => Boolean(content.features[key]))
        .map(([key, value]) => ({
          key,
          label: content.features[key](value),
          supported: true,
        }))
  const showFeatureIcons = isSelectable || Array.isArray(text.features)

  let note = null
  if (!isFree) {
    note =
      effectiveBilling === 'yearly'
        ? (text.billingNote || content.billedYearly(formatMoney(Math.round((amount / 12) * 100) / 100, plan.currency)))
        : content.billedMonthly
  }

  return (
    <article
      className={`card plan-card${plan.recommended ? ' plan-card--featured' : ''}${isSelectable ? ' plan-card--selector' : ''}`}
      aria-labelledby={nameId}
    >
      <div className="plan-card__badges">
        <span id={nameId} className="badge">
          {text.name}
        </span>
        {isSelectable && isCurrentPlan && (
          <span className="badge green">{currentPlanLabel}</span>
        )}
        {text.badge && <span className="badge badge--accent">{text.badge}</span>}
      </div>

      <h2 className="plan-card__headline">{text.headline}</h2>

      <div className="plan-card__price">
        {isFree ? (
          <span className="plan-card__amount">{content.free}</span>
        ) : (
          <>
            <span className="plan-card__amount">{formatMoney(amount, plan.currency)}</span>
            {!isSelectable && <span className="plan-card__currency">{plan.currency}</span>}
            <span className="plan-card__period">
              {effectiveBilling === 'yearly' ? content.perYear : content.perMonth}
            </span>
          </>
        )}
      </div>
      {note ? (
        <p className="plan-card__note">{note}</p>
      ) : (
        <p className="plan-card__note plan-card__note--empty" aria-hidden="true">
          &nbsp;
        </p>
      )}
      {text.testNote ? (
        <p className="plan-card__test-note">{text.testNote}</p>
      ) : (
        <p className="plan-card__test-note plan-card__note--empty" aria-hidden="true">
          &nbsp;
        </p>
      )}
      {isSelectable && dividerSrc && <img className="plan-card__divider" src={dividerSrc} alt="" />}

      <ul className={`plan-card__features${showFeatureIcons ? ' plan-card__features--icons' : ''}`}>
        {featureItems.map((item) => (
          <li
            key={item.key}
            className={item.supported ? undefined : 'plan-card__feature--unsupported'}
          >
            {showFeatureIcons && (
              <span
                className={`plan-card__feature-check${item.supported ? '' : ' plan-card__feature-check--unsupported'}`}
                aria-hidden="true"
              >
                {item.supported ? (
                  <img src="/assets/figma-pricing/plan-check.svg" alt="" />
                ) : (
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path
                      d="M2.25 2.25L7.75 7.75M7.75 2.25L2.25 7.75"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </span>
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      <Button
        {...(isSelectable
          ? {
            type: 'button',
            onClick: () => onSelect(plan),
            disabled: isFree ? (hasActivePaidPlan || isCurrentPlan) : false,
          }
          : { to: `/register?plan=${plan.id}&billing=${effectiveBilling}` })}
        variant={isFree ? 'secondary' : 'primary'}
        size="lg"
        className="plan-card__cta"
      >
        {isSelectable
          ? isFree
            ? hasActivePaidPlan
              ? (content.includedInPlan || currentPlanLabel)
              : isCurrentPlan
                ? currentPlanLabel
                : text.cta
            : isCurrentPlan
              ? (content.renewCta ? content.renewCta(text.name) : text.cta)
              : hasActivePaidPlan && content.stackCta
                ? content.stackCta(text.name)
                : text.cta
          : text.cta}
      </Button>
    </article>
  )
}
