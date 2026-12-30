import { lazy, Suspense } from "react";
import type { ControllerLayoutModel } from "./models.js";

const LeftRightHoldLayout = lazy(() => import("./LeftRightHoldLayout.js").then((m) => ({ default: m.LeftRightHoldLayout })));
const DPadLayout = lazy(() => import("./DPadLayout.js").then((m) => ({ default: m.DPadLayout })));
const SingleButtonLayout = lazy(() => import("./SingleButtonLayout.js").then((m) => ({ default: m.SingleButtonLayout })));
const ChoiceLayout = lazy(() => import("./ChoiceLayout.js").then((m) => ({ default: m.ChoiceLayout })));
const SecretCardLayout = lazy(() => import("./SecretCardLayout.js").then((m) => ({ default: m.SecretCardLayout })));
const ShopLayout = lazy(() => import("./ShopLayout.js").then((m) => ({ default: m.ShopLayout })));
const ArenaSurvivorModernShopLayout = lazy(() => import("./ArenaSurvivorModernShopLayout.js").then((m) => ({ default: m.ArenaSurvivorModernShopLayout })));
const TapMashLayout = lazy(() => import("./TapMashLayout.js").then((m) => ({ default: m.TapMashLayout })));
const VirtualJoystickLayout = lazy(() => import("./VirtualJoystickLayout.js").then((m) => ({ default: m.VirtualJoystickLayout })));
const ChaosKommandoLayout = lazy(() => import("./ChaosKommandoLayout.js").then((m) => ({ default: m.ChaosKommandoLayout })));
const TowerDefenseLayout = lazy(() => import("./TowerDefenseLayout.js").then((m) => ({ default: m.TowerDefenseLayout })));
const TwinStickLayout = lazy(() => import("./TwinStickLayout.js").then((m) => ({ default: m.TwinStickLayout })));
const DrawingGuessLayout = lazy(() => import("./DrawingGuessLayout.js").then((m) => ({ default: m.DrawingGuessLayout })));
const RacingControlsLayout = lazy(() => import("./RacingControlsLayout.js").then((m) => ({ default: m.RacingControlsLayout })));
const SchaetzoramaLayout = lazy(() => import("./SchaetzoramaLayout.js").then((m) => ({ default: m.SchaetzoramaLayout })));
const WordTilesLayout = lazy(() => import("./WordTilesLayout.js").then((m) => ({ default: m.WordTilesLayout })));
const SpellCastingLayout = lazy(() => import("./SpellCastingLayout.js").then((m) => ({ default: m.SpellCastingLayout })));
const MagicArenaLayout = lazy(() => import("./MagicArenaLayout.js").then((m) => ({ default: m.MagicArenaLayout })));
const CardHandLayout = lazy(() => import("./CardHandLayout.js").then((m) => ({ default: m.CardHandLayout })));
const DungeonPartyLayout = lazy(() => import("./DungeonPartyLayout.js").then((m) => ({ default: m.DungeonPartyLayout })));
const SocialPartyLayout = lazy(() => import("./SocialPartyLayout.js").then((m) => ({ default: m.SocialPartyLayout })));
const DungeonGuildLayout = lazy(() => import("./DungeonGuildLayout.js").then((m) => ({ default: m.DungeonGuildLayout })));

interface ControllerLayoutRendererProps {
  model: ControllerLayoutModel;
}

function renderLayout(model: ControllerLayoutModel) {
  switch (model.kind) {
    case "left_right_hold":
      return <LeftRightHoldLayout model={model} />;
    case "dpad":
      return <DPadLayout model={model} />;
    case "virtual_joystick":
      return <VirtualJoystickLayout model={model} />;
    case "racing_controls":
      return <RacingControlsLayout model={model} />;
    case "chaos_kommando_controls":
      return <ChaosKommandoLayout model={model} />;
    case "tower_defense":
      return <TowerDefenseLayout model={model} />;
    case "twin_stick":
      return <TwinStickLayout model={model} />;
    case "spell_casting":
      return <SpellCastingLayout model={model} />;
    case "shop":
      return <ShopLayout model={model} />;
    case "arena_survivor_modern_shop":
      return <ArenaSurvivorModernShopLayout model={model} />;
    case "single_button":
      return <SingleButtonLayout model={model} />;
    case "choice":
      return <ChoiceLayout model={model} />;
    case "secret_card":
      return <SecretCardLayout model={model} />;
    case "tap_mash":
      return <TapMashLayout model={model} />;
    case "drawing_guess":
      return <DrawingGuessLayout model={model} />;
    case "schaetzorama":
      return <SchaetzoramaLayout model={model} />;
    case "word_tiles_board":
      return <WordTilesLayout model={model} />;
    case "magic_arena":
      return <MagicArenaLayout model={model} />;
    case "card_hand":
      return <CardHandLayout model={model} />;
    case "dungeon_party":
      return <DungeonPartyLayout model={model} />;
    case "dungeon_guild":
      return <DungeonGuildLayout model={model} />;
    case "social_party":
      return <SocialPartyLayout model={model} />;
    default:
      return null;
  }
}

export function ControllerLayoutRenderer({ model }: ControllerLayoutRendererProps) {
  return <Suspense fallback={null}>{renderLayout(model)}</Suspense>;
}
