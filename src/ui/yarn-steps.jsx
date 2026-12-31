// Less and more yarn in 10 g steps, with the help on yarn weight. In the fold "more" of the recipe card; the amount
// itself is the field "Yarn" that is open on the card.
import { stepYarn } from '../dye-steps.js';
import { Icon, Sketch } from './components.jsx';
import { InfoBtn } from './kit.jsx';

export function YarnSteps({ grams, onChange, explain }) {
  const step = (dir, name, seed, icon) => (
    <Sketch as="button" type="button" shape="circle" seed={seed} class="step-btn" aria-label={name} disabled={stepYarn(grams, dir) === grams} onClick={() => onChange(stepYarn(grams, dir))}>
      {icon}
    </Sketch>
  );
  return (
    <div class="stepper" role="group" aria-label="Yarn in steps of 10 g">
      <span class="k muted" aria-hidden="true">yarn</span>
      {step(-1, '10 g less yarn', 'yminus', Icon.minus())}
      <span class="step-val num">{grams} g</span>
      {step(1, '10 g more yarn', 'yplus', Icon.plus())}
      <InfoBtn label="What is yarn weight?" onClick={() => explain('yarn', `${grams} g`)} />
    </div>
  );
}
