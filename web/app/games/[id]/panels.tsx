import { type Game, distributionView, driversView, formView, lineChart, panelsShown, unitsView } from "@/lib/game";

import { Drivers } from "./drivers";
import { LineMovement } from "./line-movement";
import { ManualAdjustment } from "./manual-adjustment";
import { MarginDistribution } from "./margin-distribution";
import { RecentForm } from "./recent-form";
import { UnitMatchup } from "./unit-matchup";

// What sits under The Number (S-03; Game Detail boards): below lg one column (drivers, the margin
// distribution, line movement, recent form, the unit matchup, the adjustment control), from lg two
// with the drivers and the unit matchup on the left and the curve, line movement, recent form and
// the adjustment on the right. A live or final game shows the pregame prediction's panels (TASK-090 serves it, frozen at
// kickoff); a game with a prediction and no line draws the curve with no market line or cover split;
// a game with no prediction shows none of the three (the boards draw only the header and The Number
// for these states, so the rules are the owner's, confirmed at TASK-092's plan gate). Recent form
// (TASK-094) is not from the prediction, so every game has it.

function Empty({ id, title, children }: { id: string; title: string; children: string }) {
  return (
    <section
      aria-labelledby={id}
      data-slot="drivers-empty"
      className="flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-4 pt-3.5 pb-4"
    >
      <h2 id={id} className="text-body font-semibold">
        {title}
      </h2>
      <p className="text-label text-muted-foreground">{children}</p>
    </section>
  );
}

export function GamePanels({ game }: { game: Game }) {
  const shown = panelsShown(game);
  const drivers = driversView(game);
  const distribution = distributionView(game);
  const units = unitsView(game);
  const colors = { home: game.home.color, away: game.away.color };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
      {shown && (
        <div className="lg:col-start-1 lg:row-start-1">
          {drivers ? (
            <Drivers view={drivers} />
          ) : (
            <Empty id="drivers-empty" title="Prediction drivers">
              This prediction has no driver breakdown.
            </Empty>
          )}
        </div>
      )}
      {distribution && (
        <div className="lg:col-start-2 lg:row-start-1">
          <MarginDistribution view={distribution} />
        </div>
      )}
      <div className="lg:col-start-2 lg:row-start-2">
        <LineMovement view={lineChart(game)} />
      </div>
      <div className="lg:col-start-2 lg:row-start-3">
        <RecentForm view={formView(game)} />
      </div>
      {units && (
        <div className="lg:col-start-1 lg:row-span-3 lg:row-start-2">
          <UnitMatchup view={units} colors={colors} />
        </div>
      )}
      {shown && (
        <div className="lg:col-start-2 lg:row-start-4">
          <ManualAdjustment home={game.home.school} away={game.away.school} />
        </div>
      )}
    </div>
  );
}
