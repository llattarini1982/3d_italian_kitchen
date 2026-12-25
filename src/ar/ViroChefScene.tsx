import {
  Viro3DObject,
  ViroAmbientLight,
  ViroAnimations,
  ViroARPlaneSelector,
  ViroARScene,
  ViroImage,
  ViroMaterials,
  ViroNode,
  ViroQuad,
  ViroSound,
  ViroSphere,
  ViroText,
  ViroVideo,
} from '@reactvision/react-viro';
import { useEffect, useRef, useState } from 'react';

import { AR_CLIP, arClipName, getARClip, AR_AVATAR_MODEL, HOLOGRAM_LOOK, LUCA_AVATAR, READY_VOICE, type ChefPose } from '@/hologram/config';

import { facingAngle, spotPositions } from './layout';

ViroMaterials.createMaterials({
  hologram: {
    lightingModel: 'Constant',
    diffuseColor: HOLOGRAM_LOOK.color,
    blendMode: 'Add',
    cullMode: 'None',
  },
  // Makes the cyan around Luca see-through. No depth, so his invisible background cannot hide anything.
  lucaVideo: {
    lightingModel: 'Constant',
    chromaKeyFilteringColor: AR_CLIP.keyColor,
    cullMode: 'None',
    writesToDepthBuffer: false,
  },
  hologramRing: { lightingModel: 'Constant', diffuseColor: 'rgba(47, 180, 238, 0.45)', writesToDepthBuffer: false },
  counterHighlight: { lightingModel: 'Constant', diffuseColor: 'rgba(122, 215, 255, 0.35)' },
  spotWaiting: { lightingModel: 'Constant', diffuseColor: 'rgba(47, 180, 238, 0.35)', writesToDepthBuffer: false },
  spotNext: { lightingModel: 'Constant', diffuseColor: 'rgba(255, 190, 40, 0.8)', writesToDepthBuffer: false },
  spotDone: { lightingModel: 'Constant', diffuseColor: 'rgba(46, 160, 67, 0.6)', writesToDepthBuffer: false },
});

ViroAnimations.registerAnimations({
  spotDim: { properties: { opacity: 0.45 }, duration: 700, easing: 'EaseInEaseOut' },
  spotGlow: { properties: { opacity: 1 }, duration: 700, easing: 'EaseInEaseOut' },
  spotPulse: [['spotDim', 'spotGlow']],
});

export type ARIngredient = {
  name: string;
  amount: string;
  photo?: number;
  /** The user has put the real ingredient on its spot. */
  placed: boolean;
};

/** Passed from React Native through `ViroARSceneNavigator.viroAppProps`. */
export type ARChefProps = {
  recipeId?: string;
  /** 1-based recipe step. 0 is setting out the ingredients. */
  stepNumber: number;
  pose: ChefPose;
  ingredients: ARIngredient[];
  onToggleIngredient: (index: number) => void;
  /** Change this to clear the placement and let the user pick a surface again. */
  resetKey: number;
  onPlacedChange?: (placed: boolean) => void;
};

const SCALE_LIMITS = [0.3, 3];
// Viro gesture states: 1 start, 2 move, 3 end.
const GESTURE_START = 1;

/** Luca's clip for the step: he speaks once, then keeps moving silently. Give it a new key per clip. */
function LucaVideo({ source, silent }: { source: number; silent: boolean }) {
  const video = useRef<ViroVideo>(null);
  const [spoken, setSpoken] = useState(false);
  return (
    <ViroVideo
      ref={video}
      source={source}
      materials={['lucaVideo']}
      width={AR_CLIP.width}
      height={AR_CLIP.height}
      position={[0, AR_CLIP.height / 2, 0]}
      // The clip is flat, so it always turns to the viewer.
      transformBehaviors="billboardY"
      muted={silent || spoken}
      loop={spoken}
      onFinish={() => {
        setSpoken(true);
        video.current?.seekToTime(0);
      }}
      onError={(event) => console.warn('AR clip failed to play', event.nativeEvent)}
    />
  );
}

/** Where one real ingredient goes: a marked spot, with its photo, name and amount floating above. */
function IngredientSpot({
  ingredient,
  position: [x, z],
  next,
  onPress,
}: {
  ingredient: ARIngredient;
  position: [number, number];
  next: boolean;
  onPress: () => void;
}) {
  const { name, amount, photo, placed } = ingredient;
  // Text is drawn large and scaled down so it stays sharp up close.
  const label = { fontSize: 40, color: '#ffffff', textAlign: 'center', textAlignVertical: 'center' } as const;
  const outline = { type: 'Outline', width: 4, color: '#14100c' } as const;
  return (
    <ViroNode position={[x, 0, z]} onClick={onPress}>
      <ViroQuad
        // Remount on a change of state, so a stopped pulse cannot leave the spot dim.
        key={placed ? 'done' : next ? 'next' : 'waiting'}
        position={[0, 0.003, 0]}
        rotation={[-90, 0, 0]}
        width={0.16}
        height={0.13}
        materials={[placed ? 'spotDone' : next ? 'spotNext' : 'spotWaiting']}
        animation={{ name: 'spotPulse', run: next, loop: true }}
      />
      {/* The photo goes once the real ingredient is there. */}
      <ViroNode position={[0, placed ? 0.02 : 0.045, 0]} transformBehaviors="billboardY">
        {photo && !placed ? <ViroImage source={photo} width={0.1} height={0.07} resizeMode="ScaleToFill" imageClipMode="ClipToBounds" /> : null}
        <ViroText
          text={placed ? name : `${name}\n${amount}`}
          position={[0, photo && !placed ? 0.06 : 0.02, 0.002]}
          scale={[0.035, 0.035, 0.035]}
          width={5.2}
          height={1.2}
          style={label}
          outerStroke={outline}
          textClipMode="None"
        />
      </ViroNode>
    </ViroNode>
  );
}

/** Luca on the counter, with pinch, twist and drag. Remount (new key) to reset his size and turn. */
function PlacedChef({ facing, ...props }: ARChefProps & { facing: number }) {
  const { recipeId, stepNumber, pose, ingredients, onToggleIngredient } = props;
  const [scale, setScale] = useState(1);
  const [twist, setTwist] = useState(0);
  const [modelFailed, setModelFailed] = useState(false);
  // Values at the start of the current pinch or twist.
  const gestureStart = useRef({ scale: 1, twist: 0 });
  const model = AR_AVATAR_MODEL;
  const avatarScale = LUCA_AVATAR.scale * LUCA_AVATAR.arScale;
  const clip = getARClip(recipeId, stepNumber);
  const settingOut = stepNumber === 0;
  const spots = spotPositions(ingredients.length);
  const next = ingredients.findIndex((item) => !item.placed);
  const allPlaced = ingredients.length > 0 && next === -1;

  return (
    <ViroNode
      dragType="FixedToWorld"
      onDrag={() => undefined}
      rotation={[0, facing + twist, 0]}
      onPinch={(state, factor) => {
        if (state === GESTURE_START) gestureStart.current.scale = scale;
        const nextScale = gestureStart.current.scale * factor;
        setScale(Math.min(SCALE_LIMITS[1], Math.max(SCALE_LIMITS[0], nextScale)));
      }}
      onRotate={(state, degrees) => {
        if (state === GESTURE_START) gestureStart.current.twist = twist;
        setTwist(gestureStart.current.twist - degrees);
      }}>
      {/* Only Luca resizes: the spots stay big enough for real ingredients. */}
      <ViroNode scale={[scale, scale, scale]}>
        {/* Projection ring on the counter. */}
        <ViroSphere position={[0, 0.002, 0]} radius={0.1} scale={[1, 0.01, 1]} materials={['hologramRing']} />
        {model && !modelFailed ? (
          <Viro3DObject
            source={typeof model === 'number' ? model : { uri: model }}
            type={typeof model === 'string' && model.toLowerCase().endsWith('.gltf') ? 'GLTF' : 'GLB'}
            scale={[avatarScale, avatarScale, avatarScale]}
            rotation={[0, (LUCA_AVATAR.rotationY * 180) / Math.PI, 0]}
            materials={['hologram']}
            opacity={0.85}
            animation={{ name: arClipName(recipeId, stepNumber, pose), run: true, loop: true }}
            onError={() => setModelFailed(true)}
          />
        ) : (
          <LucaVideo key={clip} source={clip} silent={settingOut && allPlaced} />
        )}
      </ViroNode>
      {settingOut
        ? ingredients.map((ingredient, index) => (
            <IngredientSpot
              key={ingredient.name}
              ingredient={ingredient}
              position={spots[index]}
              next={index === next}
              onPress={() => onToggleIngredient(index)}
            />
          ))
        : null}
      {settingOut && allPlaced ? <ViroSound source={READY_VOICE} /> : null}
    </ViroNode>
  );
}

/**
 * Development-build AR scene. Loaded only outside Expo Go (see ARChefExperience).
 * Detected counters are highlighted; a tap places Luca at the touched point with the ingredient
 * spots between him and the user. Pinch resizes him, a two-finger twist turns the layout, a drag moves it.
 */
export function ViroChefScene(props: { sceneNavigator: { viroAppProps: ARChefProps } }) {
  const appProps = props.sceneNavigator.viroAppProps;
  const { resetKey, onPlacedChange } = appProps;
  const scene = useRef<ViroARScene>(null);
  const selector = useRef<ViroARPlaneSelector>(null);
  const [facing, setFacing] = useState(0);

  useEffect(() => {
    selector.current?.reset();
    onPlacedChange?.(false);
    // Only a new resetKey should clear the placement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  return (
    <ViroARScene
      ref={scene}
      anchorDetectionTypes="PlanesHorizontal"
      onAnchorFound={(anchor) => selector.current?.handleAnchorFound(anchor)}
      onAnchorUpdated={(anchor) => selector.current?.handleAnchorUpdated(anchor)}
      onAnchorRemoved={(anchor) => anchor && selector.current?.handleAnchorRemoved(anchor)}>
      <ViroAmbientLight color="#ffffff" intensity={300} />
      <ViroARPlaneSelector
        ref={selector}
        alignment="HorizontalUpward"
        minHeight={0.2}
        minWidth={0.2}
        material="counterHighlight"
        hideOverlayOnSelection
        onPlaneSelected={(plane, tap) => {
          onPlacedChange?.(true);
          // A detected surface is turned at random, so turn the layout towards the phone.
          const toLocal = (point: number[]) =>
            selector.current!._worldToLocal(
              point as [number, number, number],
              plane.position as [number, number, number],
              plane.rotation as [number, number, number],
            );
          scene.current
            ?.getCameraOrientationAsync()
            .then((camera) => {
              if (tap && selector.current) setFacing(facingAngle(toLocal(tap), toLocal(camera.position)));
            })
            .catch(() => undefined); // Still usable: the user can twist the layout round.
        }}>
        <PlacedChef key={resetKey} {...appProps} facing={facing} />
      </ViroARPlaneSelector>
    </ViroARScene>
  );
}
