<script setup lang="ts">
import type { Option } from "@/components/AppSelect.vue";
import type { Tree } from "@/components/AppTree.vue";
import type { ValueOf } from "type-fest";
import {
  computed,
  onMounted,
  ref,
  toRaw,
  useTemplateRef,
  watch,
  watchEffect,
} from "vue";
import { event } from "vue-gtag";
import draggable from "vuedraggable";
import {
  extraLocations,
  getDownloadStatistic,
  getLevel,
  getLevels,
  getLocation,
  getLocations,
  getSourceCitation,
  getStatistic,
  getStatistics,
} from "@/api";
import locationGroups from "@/api/data/location-groups.json";
import statisticGroups from "@/api/data/statistic-groups.json";
import AppButton from "@/components/AppButton.vue";
import AppCheckbox from "@/components/AppCheckbox.vue";
import AppCollapsible from "@/components/AppCollapsible.vue";
import AppCopyButton from "@/components/AppCopyButton.vue";
import AppLink from "@/components/AppLink.vue";
import AppMap from "@/components/AppMap.vue";
import AppNumber from "@/components/AppNumber.vue";
import AppSelect from "@/components/AppSelect.vue";
import AppSlider from "@/components/AppSlider.vue";
import AppTooltip from "@/components/AppTooltip.vue";
import AppTree from "@/components/AppTree.vue";
import { backgroundOptions, defaultBackground } from "@/components/background";
import { defaultGradient, gradientOptions } from "@/components/gradient";
import { appTitle } from "@/meta";
import { jsonParam, numberParam, useParam } from "@/pages";
import TheTour from "@/pages/home/TheTour.vue";
import { useQuery } from "@/util/composables";
import { downloadJson, downloadPng } from "@/util/download";
import { formatValue } from "@/util/math";
import { getValue } from "@/util/types";
import {
  Crop,
  Download,
  Feather,
  Fullscreen,
  GraduationCap,
  Hospital,
  Info,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Ruler,
  SwatchBook,
  VectorPolygon,
  X,
} from "@lucide/vue";
import { useFullscreen } from "@vueuse/core";
import { toBlob } from "html-to-image";
import { isEmpty, isEqual, pick } from "lodash";

/** element refs */
const mapGridElement = useTemplateRef("mapGridElement");
const mapElements = useTemplateRef("mapElements");

/** default selected maps */
const defaultMap = () => ({
  level: "county",
  statistic: "sociodemographics;Total",
  factors: {},
  locations: [],
});

type SelectedMap = {
  level: string;
  statistic: string;
  factors: Record<string, string>;
  locations: string[];
};

/** selected maps state */
const selectedMaps = useParam(
  "maps",
  [defaultMap()],
  jsonParam<SelectedMap[]>([]),
);

/** reset selected map to default */
const resetMap = () => (selectedMaps.value[selectedIndex.value] = defaultMap());

/** maximum maps to be compared */
const maxMaps = 12;

/** selected map index */
const selectedIndex = ref(0);

/** get selected map object */
const selectedMap = () => {
  const selected = selectedMaps.value[selectedIndex.value];
  if (!selected) throw Error("selected map out of bounds");
  return selected;
};

/** map zoom state */
const zoom = useParam("zoom", 0, numberParam);
const lat = useParam("lat", 0, numberParam);
const long = useParam("long", 0, numberParam);
const syncViews = ref(true);

/** map style state */
const showLegends = ref(true);
const selectedBackground = ref(defaultBackground);
const selectedGradient = ref(defaultGradient);
const backgroundOpacity = ref(1);
const geographyOpacity = ref(0.75);
const locationOpacity = ref(1);
const flipGradient = ref(false);
const scaleSteps = ref(5);
const niceSteps = ref(false);
const scalePower = ref(1);
const manualMinMax = ref(false);
const manualMin = ref(0);
const manualMax = ref(1);
const mapWidth = ref(0);
const mapHeight = ref(0);

/** highlighted map index */
const highlightedIndex = ref(-1);

/** event listeners to handle map highlighting */
const highlightListeners = (index: number) => ({
  onfocus: () => (highlightedIndex.value = index),
  onblur: () => (highlightedIndex.value = -1),
  onmouseenter: () => (highlightedIndex.value = index),
  onmouseleave: () => (highlightedIndex.value = -1),
});

/** load geographic level data */
const {
  query: loadLevels,
  data: levels,
  status: levelStatus,
} = useQuery(getLevels, {});

onMounted(async () => {
  await loadLevels();
  console.debug("levels", toRaw(levels.value));
});

/** geographic levels, as select options */
const levelOptions = computed(() =>
  Object.entries(levels.value).map(([level, { label }]) => ({
    id: level,
    label,
    secondary: statistics.value[selectedMap().statistic]?.levels.includes(level)
      ? undefined
      : "no data",
  })),
);

/** load statistic data */
const {
  query: loadStatistics,
  data: statistics,
  status: statisticStatus,
} = useQuery(getStatistics, {});

onMounted(async () => {
  await loadStatistics();
  console.debug("statistics", toRaw(statistics.value));
});

export type Groups = {
  [group: string]: Groups | null;
};

/** statistics, as tree options */
const statisticOptions = computed(() => {
  const get = (groups: Groups = statisticGroups): Tree[] =>
    Object.entries(groups).map(([statisticOrGroup, value]) => ({
      id: statisticOrGroup,
      label: statistics.value[statisticOrGroup]?.label ?? statisticOrGroup,
      children: value ? get(value) : [],
    }));
  return get();
});

/** statistics, as grouping paths */
const statisticPaths = computed(() => {
  const flatten = (groups: Groups, path: string[] = []): string[][] =>
    Object.entries(groups).flatMap(([key, value]) =>
      value === null ? [[...path, key]] : flatten(value, [...path, key]),
    );
  const paths = flatten(statisticGroups);
  return Object.fromEntries(
    paths.map((path) => {
      const id = path.at(-1) ?? "";
      const parents = path.slice(0, -1);
      const statistic = statistics.value[id]?.label ?? id;
      return [id, parents.concat(statistic)];
    }),
  );
});

/** load location data */
const {
  query: loadLocations,
  data: locations,
  status: locationsStatus,
} = useQuery(getLocations, {});

onMounted(async () => {
  await loadLocations();
  console.debug("locations", toRaw(locations.value));
});

/** locations, as select options */
const locationOptions = computed(() =>
  Object.entries(locationGroups).flatMap(([group, list]) => [
    { group },
    ...Object.keys(list).map((location) => ({
      id: location,
      label: locations.value[location]?.label ?? "",
    })),
  ]),
);

/** load maps data */
const {
  query: loadMapData,
  data: mapData,
  status: mapDataStatus,
} = useQuery(async () => {
  /** analytics event */
  event("selectedMaps", { _value: selectedMaps.value });

  /** query all maps in parallel */
  const maps = await Promise.all(
    toRaw(selectedMaps.value).map(async (selected) => {
      /** load geography */
      const geography = await getLevel(selected.level);
      /** load statistic */
      const statistic = await getStatistic(
        selected.statistic,
        selected.level,
        pick(
          selected.factors,
          /** only keep factors that statistic supports */
          Object.keys(statistics.value[selected.statistic]?.factors ?? []),
        ),
      );
      /** load locations */
      const locations = await Promise.all(selected.locations.map(getLocation));

      /** add extra properties to geography */
      const geographyExtras = {
        ...geography,
        features: geography.features.map((feature) => {
          const value = getValue(statistic.values, feature.id);
          return {
            ...feature,
            properties: {
              ...feature.properties,
              id: feature.id,
              statistic:
                statistics.value[selected.statistic]?.label ??
                selected.statistic,
              value: value?.value,
              aac: value?.aac,
            },
          };
        }),
      };

      return { selected, geography: geographyExtras, statistic, locations };
    }),
  );

  console.debug("maps", maps);

  return maps;
}, []);

type GeographyProperties =
  (typeof mapData.value)[number]["geography"]["features"][number]["properties"];
type LocationProperties =
  (typeof mapData.value)[number]["locations"][number]["features"][number]["properties"];
type FeatureProperties = GeographyProperties & LocationProperties;

/** re-load data when selected maps change */
watch(selectedMaps, loadMapData, { immediate: true, deep: true });

/** all possible factors for any statistic */
const factors = computed(() => {
  const factors: ValueOf<typeof statistics.value>["factors"] = {};
  for (const statistic of Object.values(statistics.value))
    for (const [factor, { label, values }] of Object.entries(
      statistic.factors,
    )) {
      factors[factor] ??= { label, default: undefined, values: {} };
      for (const [value, { label }] of Object.entries(values))
        if (!(value in factors[factor].values))
          factors[factor].values[value] = { label };
    }

  console.debug("factors", toRaw(factors));

  return factors;
});

/** factors to show for selected statistic */
const factorOptions = computed(() => {
  const options: Record<string, { label: string; options: Option[] }> = {};

  /** selected statistic */
  const statistic = statistics.value[selectedMap().statistic];

  /** available factors in selected statistic */
  const available = statistic?.factors ?? {};

  for (const [factor, { label, values }] of Object.entries(factors.value)) {
    /** if factor available for statistic */
    if (!(factor in available)) continue;

    options[factor] = {
      label,
      options: Object.entries(values).map(([id, { label }]) => ({
        id,
        label: label,
        /** if factor value available for statistic */
        secondary: available[factor]?.values[id] ? undefined : "no data",
      })),
    };
  }

  return options;
});

/**
 * select statistic, dropping selected factor values the new statistic doesn't
 * have (e.g. mortality's stage "NA" when switching to incidence), so they get
 * replaced with the new statistic's defaults below. done in the same tick as
 * setting the statistic (rather than in a watcher), so the url param sync sees
 * both changes at once and doesn't restore the stale factors.
 */
const selectStatistic = (statistic: string) => {
  const available = statistics.value[statistic]?.factors;
  const factors = { ...selectedMap().factors };
  if (available)
    for (const [factor, value] of Object.entries(factors)) {
      const values = available[factor]?.values;
      if (values && Object.keys(values).length && !(value in values))
        delete factors[factor];
    }
  selectedMap().statistic = statistic;
  selectedMap().factors = factors;
};

/** auto-select default factors */
watchEffect(() => {
  /** factors available for selected statistic */
  const available = statistics.value[selectedMap().statistic]?.factors ?? {};

  for (const [factor, { default: _default }] of Object.entries(available)) {
    /** if already selected, ignore */
    if (factor in selectedMap().factors) continue;
    /**
     * use this statistic's own default, not the first of the values merged
     * across all statistics, which may not exist for this statistic
     */
    if (!_default) continue;
    /** set default */
    selectedMap().factors[factor] = _default;
  }
});

/** page title */
watchEffect(() => {
  const maps = selectedMaps.value.length;
  const statistic = statistics.value[selectedMap().statistic]?.label;
  const locations = selectedMap().locations.length;
  appTitle.value = [
    maps > 1 ? `${maps.toLocaleString()} maps` : statistic ? statistic : "",
    locations ? `${locations.toLocaleString()} locations` : "",
  ].filter(Boolean);
});

/** add map to comparison */
const addMap = () => {
  selectedMaps.value.push(defaultMap());
  selectedIndex.value = selectedMaps.value.length - 1;
};

/** delete map from comparison */
const deleteMap = (index: number) => {
  /** index in range */
  if (index < 0 || index >= selectedMaps.value.length) return;

  /** delete map */
  selectedMaps.value.splice(index, 1);

  if (selectedMaps.value.length === 0) {
    /** no maps left */
    addMap();
    selectedIndex.value = 0;
  } else if (index < selectedIndex.value) {
    /** deleted index is before selected index */
    selectedIndex.value--;
  } else if (
    index === selectedMaps.value.length &&
    selectedIndex.value === selectedMaps.value.length
  ) {
    /** deleted and selected index are at end */
    selectedIndex.value--;
  }
};

/** how many cols to arrange compare maps in */
const mapCols = computed(() => {
  switch (mapData.value.length) {
    case 1:
      return 1;
    case 2:
    case 4:
      return 2;
    case 3:
    case 5:
    case 6:
    case 7:
    case 9:
    case 11:
      return 3;
    case 8:
    case 12:
      return 4;
    case 10:
      return 5;
  }
  return 3;
});

/** download statistic from tree click */
const onTreeDownload = (statistic = "") => {
  const level = selectedMap().level;
  /** analytics event */
  event("downloadStatistic", { _value: { level, statistic } });
  return getDownloadStatistic(level, statistic);
};

/** reset customizations and map to defaults */
const resetCustomizations = async () => {
  zoom.value = 0;
  lat.value = 0;
  long.value = 0;
  showLegends.value = true;
  selectedBackground.value = defaultBackground;
  selectedGradient.value = defaultGradient;
  backgroundOpacity.value = 1;
  geographyOpacity.value = 0.75;
  locationOpacity.value = 1;
  flipGradient.value = false;
  scaleSteps.value = 6;
  niceSteps.value = false;
  scalePower.value = 1;
  manualMinMax.value = false;
  mapWidth.value = 0;
  mapHeight.value = 0;
};

/** fit all maps */
const fit = () => mapElements.value?.forEach((map) => map?.fit());

/** download maps as pngs */
const downloadMapImage = async () => {
  if (!mapGridElement.value) return;

  /** convert to image */
  const blob = await toBlob(mapGridElement.value, {
    width: mapWidth.value,
    height: mapHeight.value,
    filter: (node) => {
      if (node instanceof HTMLElement)
        return !node.hasAttribute("data-save-hide");
      return true;
    },
  });

  if (blob) downloadPng(blob, "map");
};

/** download maps as geo data */
const downloadMapGeo = async () => {
  if (!mapElements.value?.length) return;

  /** download json files */
  for (const map of mapElements.value) {
    const geo = map?.getGeo();
    if (!geo) continue;

    /** clean up feature properties */
    geo.features.forEach((feature) => {
      const properties = feature.properties as FeatureProperties | null;
      if (!properties) return;
      /** opt out of certain props, leave in by default */
      delete properties.fit_kits;
      delete properties.radon_kits;
      delete properties.total_kits;
      delete properties.community_events;
      delete properties.health_fairs;
      delete properties.educational_talks;
      delete properties.radio_talks;
      delete properties.school_church_events;
      delete properties.total_events;
      delete properties.womens_wellness_centers;
      delete properties["2morrow_signups"];
      delete properties.has_fit_kits;
      delete properties.has_radon_kits;
      delete properties.has_2morrow;
      delete properties.has_womens_wellness_center;
      delete properties.has_both_kits;
      delete properties.has_any_activity;
      delete properties.has_all;
    });

    downloadJson(geo, "map-geo");
  }
};

/** toggle fullscreen on element */
const { toggle: fullscreen } = useFullscreen(mapGridElement);
</script>

<template>
  <section class="p-8">
    <div
      class="grid gap-8 max-md:grid-cols-1 md:grid-cols-[--spacing(100)_1fr]"
      :style="{ '--cols': mapCols }"
    >
      <!-- left panel -->
      <div class="flex flex-col gap-4" role="group">
        <!-- reset map -->
        <AppTooltip
          v-if="!isEqual(selectedMap(), defaultMap())"
          content="Reset current map selections to defaults"
        >
          <AppButton design="accent" @click="resetMap">
            Reset<RefreshCw />
          </AppButton>
        </AppTooltip>

        <!-- geographic level -->
        <AppSelect
          id="geographic-level"
          v-model="selectedMap().level"
          :options="levelOptions"
          class="gap-2 rounded-md border border-gray bg-white p-4"
          :class="[
            levelStatus === 'loading' && 'animate-loading',
            levelStatus === 'error' && 'animate-error',
          ]"
        >
          <VectorPolygon
            class="size-6 rounded-full bg-pale-gold p-1 text-dark-gold"
          />
          Geographic level
        </AppSelect>

        <!-- statistic -->
        <AppTree
          id="statistic"
          :model-value="selectedMap().statistic"
          :tree="statisticOptions"
          class="max-h-200 min-h-60 resize-y gap-2 overflow-y-hidden rounded-md border border-gray bg-white p-4 [:not([style*=height])]:grow [:not([style*=height])]:basis-0"
          :class="[
            statisticStatus === 'loading' && 'animate-loading',
            statisticStatus === 'error' && 'animate-error',
          ]"
          @update:model-value="selectStatistic"
        >
          <template #default>
            <Ruler
              class="size-6 rounded-full bg-pale-gold p-1 text-dark-gold"
            />
            Statistic
          </template>
          <template #selected="{ value }">
            {{ statisticPaths[value]?.join(" > ") ?? value }}
          </template>
          <template #action="{ child }">
            <AppTooltip v-if="child.id" content="Download statistic data">
              <AppButton
                :to="onTreeDownload(child.id)"
                design="none"
                class="p-1! text-light-gray hover:text-black"
              >
                <Download />
              </AppButton>
            </AppTooltip>
          </template>
        </AppTree>

        <!-- factors -->
        <div
          v-if="!isEmpty(factorOptions)"
          class="grid grid-cols-[min-content_1fr] items-center gap-2 rounded-md border border-gray bg-white p-4"
        >
          <div class="col-span-full flex items-center gap-2">
            <SwatchBook
              class="size-6 rounded-full bg-pale-gold p-1 text-dark-gold"
            />
            Factors
          </div>
          <template
            v-for="({ label, options }, factor, index) in factorOptions"
            :key="index"
          >
            <AppSelect
              v-model="selectedMap().factors[factor]!"
              :options="options"
              class="contents!"
              :label="label"
            />
          </template>
        </div>

        <!-- resources -->
        <AppSelect
          id="resources"
          v-model="selectedMap().locations"
          multi
          :options="locationOptions"
          class="rounded-md border border-gray bg-white p-4"
          :class="[
            locationsStatus === 'loading' && 'animate-loading',
            locationsStatus === 'error' && 'animate-error',
          ]"
        >
          <Hospital
            class="size-6 rounded-full bg-pale-gold p-1 text-dark-gold"
          />
          Resources
          <span class="text-sm text-gray">and other locations</span>
        </AppSelect>

        <!-- compare -->
        <AppCollapsible id="compare" label="Compare">
          <p class="text-center">
            Comparing <strong>{{ selectedMaps.length }}</strong> map(s)
          </p>
          <div class="grid grid-cols-3 gap-4">
            <draggable
              v-model="selectedMaps"
              :item-key="JSON.stringify"
              class="contents"
            >
              <template #item="{ index }: { index: number }">
                <div class="relative aspect-4/3">
                  <AppTooltip content="Click to select, drag to reorder">
                    <button
                      v-bind="highlightListeners(index)"
                      class="size-full overflow-hidden border-2 bg-pale"
                      :class="
                        selectedIndex === index
                          ? 'border-gold'
                          : 'border-light-gray hover:border-gold'
                      "
                      @click="selectedIndex = index"
                    >
                      <img
                        v-if="mapElements?.[index]?.thumbnail"
                        :src="mapElements?.[index]?.thumbnail"
                        alt=""
                        class="size-full object-cover"
                      />
                    </button>
                  </AppTooltip>

                  <AppTooltip content="Remove map from comparison">
                    <button
                      v-bind="highlightListeners(index)"
                      class="absolute top-0.5 right-0.5 z-10 size-6 bg-pale hover:text-gray"
                      @click="deleteMap(index)"
                    >
                      <X />
                    </button>
                  </AppTooltip>
                </div>
              </template>
            </draggable>
          </div>
          <AppButton
            :disabled="selectedMaps.length >= maxMaps"
            @click="addMap()"
          >
            Add
            <Plus />
          </AppButton>
        </AppCollapsible>

        <!-- customization -->
        <AppCollapsible id="customizations" label="Customization">
          <div class="grid grid-cols-2 gap-2 max-sm:grid-cols-1">
            <!-- legend -->
            <AppTooltip content="Show/hide legend panels on map">
              <AppCheckbox v-model="showLegends" label="Show legends" />
            </AppTooltip>

            <!-- link map -->
            <AppTooltip content="When comparing maps, keep views in sync">
              <AppCheckbox v-model="syncViews" label="Sync map views" />
            </AppTooltip>
          </div>

          <!-- gradient -->
          <div class="grid grid-cols-[1fr_min-content] items-end gap-2">
            <AppTooltip content="Gradient to use for coloring map data">
              <AppSelect
                v-model="selectedGradient"
                label="Gradient"
                :options="gradientOptions"
                :truncate="true"
              >
                <template #preview="{ option }">
                  <svg
                    :viewBox="`0 0 10 1`"
                    preserveAspectRatio="none"
                    class="-my-2 h-6 w-12"
                    :class="flipGradient && '-scale-x-100'"
                  >
                    <defs>
                      <linearGradient :id="option?.id">
                        <stop
                          v-for="(color, index) in option?.colors"
                          :key="index"
                          :offset="
                            100 * (index / ((option?.colors.length || 1) - 1)) +
                            '%'
                          "
                          :stop-color="color"
                        />
                      </linearGradient>
                    </defs>
                    <rect
                      :fill="`url('#${option?.id}')`"
                      x="0"
                      y="0"
                      width="10"
                      height="1"
                    />
                  </svg>
                </template>
              </AppSelect>
            </AppTooltip>
            <AppTooltip content="Reverse direction of color gradient">
              <AppCheckbox v-model="flipGradient" label="Flip" />
            </AppTooltip>
          </div>

          <!-- background layer -->
          <AppTooltip content="Provider to use for background map layer">
            <AppSelect
              v-model="selectedBackground"
              label="Background layer"
              :options="backgroundOptions"
            >
              <template #preview="{ option }">
                <div class="size-12 shrink-0 overflow-hidden bg-gray">
                  <img
                    :src="option?.image"
                    alt=""
                    class="size-full translate-x-14/10 translate-y-7/10 scale-500"
                  />
                </div>
              </template>
            </AppSelect>
          </AppTooltip>

          <!-- scale min/max -->
          <AppTooltip content="Manually set scale min/max">
            <AppCheckbox v-model="manualMinMax" label="Manual min/max" />
          </AppTooltip>
          <div v-if="manualMinMax" class="grid grid-cols-2 gap-2">
            <AppTooltip content="Manual scale min">
              <AppNumber
                v-model="manualMin"
                :min="-Infinity"
                :max="Infinity"
                :step="0.01"
                label="Min"
              />
            </AppTooltip>
            <AppTooltip content="Manual scale max">
              <AppNumber
                v-model="manualMax"
                :min="-Infinity"
                :max="Infinity"
                :step="0.01"
                label="Max"
              />
            </AppTooltip>
          </div>

          <!-- scale steps -->
          <div class="grid grid-cols-2 gap-2">
            <AppTooltip>
              <AppNumber
                v-model="scalePower"
                :min="scalePower < 1 ? 0.05 : 0"
                :max="10"
                :step="scalePower < 1 ? 0.05 : 0.5"
                label="Scale power"
              />
              <template #content>
                Power to raise step ranges by. Only affects which colors are
                assigned to which values.
                <br />
                <br />
                = 1 is linear
                <br />
                &gt; 1 exaggerates differences at low values
                <br />
                &lt; 1 exaggerates differences at high values
              </template>
            </AppTooltip>

            <AppTooltip
              content='Number of bins to divide data into for coloring. If "nice steps" on, only approximate.'
            >
              <AppNumber
                v-model="scaleSteps"
                :min="2"
                :max="10"
                :step="1"
                label="Scale steps"
              />
            </AppTooltip>
          </div>
          <AppTooltip
            content="Adjust number of scale steps to get nice, round intervals (when power = 1)"
          >
            <AppCheckbox v-model="niceSteps" label="Nice steps" />
          </AppTooltip>

          <!-- layer opacities -->
          <AppTooltip content="Transparency of background layer">
            <AppSlider
              v-model="backgroundOpacity"
              label="Background transparency"
            />
          </AppTooltip>
          <AppTooltip content="Transparency of geography layer">
            <AppSlider
              v-model="geographyOpacity"
              label="Geography transparency"
            />
          </AppTooltip>
          <AppTooltip content="Transparency of resources & locations layer">
            <AppSlider
              v-model="locationOpacity"
              label="Locations transparency"
            />
          </AppTooltip>

          <!-- dimensions -->
          <AppTooltip
            content="Exact dimensions of map. Useful to set before downloading as image. Leave as 0 to fit to page."
          >
            <label class="flex cursor-pointer flex-col items-stretch gap-1">
              <span>Map dimensions</span>
              <div
                class="grid grid-cols-[1fr_min-content_1fr] items-center gap-2"
              >
                <AppNumber
                  v-model="mapWidth"
                  label="Map width"
                  :hide-label="true"
                  :max="2000"
                  :step="100"
                />
                <span>&times;</span>
                <AppNumber
                  v-model="mapHeight"
                  label="Map height"
                  :hide-label="true"
                  :max="2000"
                  :step="100"
                />
              </div>
            </label>
          </AppTooltip>

          <!-- reset -->
          <AppTooltip content="Reset customizations to defaults">
            <AppButton design="accent" @click="resetCustomizations">
              <RefreshCw />
              Reset
            </AppButton>
          </AppTooltip>
        </AppCollapsible>
      </div>

      <!-- right panel -->
      <div
        class="flex h-[calc(100vh-(--spacing(16))-var(--header-height)-var(--footer-height))] min-h-100 flex-col items-stretch gap-4 overflow-auto md:sticky md:inset-y-8"
      >
        <!-- maps -->
        <div
          id="map-grid"
          ref="mapGridElement"
          class="grid h-(--height) w-(--width) grid-cols-[repeat(var(--cols),1fr)] gap-1 overflow-hidden rounded-md border border-gray bg-dark-gray transition max-md:h-[90dvh]"
          :class="[
            mapDataStatus === 'loading' && 'animate-loading',
            mapDataStatus === 'error' && 'animate-error',
            mapHeight ? 'shrink-0' : 'grow',
          ]"
          :style="{
            '--width': mapWidth ? `${mapWidth}px` : '',
            '--height': mapHeight ? `${mapHeight}px` : '',
          }"
        >
          <AppMap
            v-for="(
              { selected, geography, statistic, locations }, index
            ) in mapData"
            :key="index"
            ref="mapElements"
            v-bind="
              syncViews || index === 0
                ? {
                    zoom,
                    lat,
                    long,
                    'onUpdate:zoom': (value) => (zoom = value),
                    'onUpdate:lat': (value) => (lat = value),
                    'onUpdate:long': (value) => (long = value),
                  }
                : {}
            "
            :class="[
              index === highlightedIndex
                ? 'relative z-10 after:absolute after:inset-0 after:inset-ring-6 after:inset-ring-gold after:transition-all'
                : '',
            ]"
            :geography="geography"
            :locations="locations"
            :min="manualMinMax ? manualMin : statistic.min"
            :max="manualMinMax ? manualMax : statistic.max"
            :unit="statistic.unit"
            :show-legends="showLegends"
            :background-opacity="backgroundOpacity"
            :geography-opacity="geographyOpacity"
            :location-opacity="locationOpacity"
            :background="selectedBackground"
            :gradient="selectedGradient"
            :flip-gradient="flipGradient"
            :scale-steps="scaleSteps"
            :nice-steps="niceSteps"
            :scale-power="scalePower"
            :scale-values="statistic.order"
          >
            <!-- main legend -->
            <template #top-left-upper>
              <div>
                <!-- selected statistic -->
                <span
                  v-for="(part, index) in [
                    levels[selected.level]?.label,
                    ...(statisticPaths[selected.statistic] ?? []),
                  ]"
                  :key="index"
                  class="not-last:text-sm last:w-full last:font-bold not-last:[&_br]:hidden last:[&_span]:hidden"
                >
                  <br />{{ part }}<span>... </span>
                </span>
              </div>
              <!-- selected factors -->
              <div class="text-sm">
                {{
                  Object.entries(selected.factors)
                    /** only factors that statistic supports */
                    .filter(
                      ([factor]) =>
                        statistics[selected.statistic]?.factors[factor],
                    )
                    .map(
                      ([factor, value]) =>
                        /** get value label */
                        statistics[selected.statistic]?.factors[factor]?.values[
                          value
                        ]?.label ?? value,
                    )
                    .join(", ")
                }}
              </div>
            </template>

            <template #top-left-lower>
              <div class="flex items-center gap-2">
                <AppLink :to="statistic.source.link" class="text-sm">
                  {{ statistic.source.label }}
                  <template v-if="statistic.source.id">
                    ({{ statistic.source.id }})
                  </template>
                  {{ statistic.source.date }}
                </AppLink>
                <AppTooltip content="Copy citation text to clipboard">
                  <AppCopyButton
                    :text="getSourceCitation(statistic.source)"
                    data-save-hide
                  />
                </AppTooltip>
              </div>

              <div
                v-if="
                  geography.features.every(
                    (feature) => feature.properties.value === undefined,
                  )
                "
                class="rounded-md border border-gray bg-pale-gold p-2 text-sm"
              >
                No data for this combo of level/statistic, try changing one of
                them.
              </div>

              <div v-if="statistic.state">
                State: {{ formatValue(statistic.state, statistic.unit) }}
              </div>
            </template>

            <!-- geography popup -->
            <template #geography-popup="{ geography }">
              {{ console.debug("geography", geography) }}

              <dl>
                <!-- overview -->

                <template v-if="geography.name">
                  <dt>Name</dt>
                  <dd>{{ geography.name }}</dd>
                </template>

                <template v-if="geography.level">
                  <dt>Level</dt>
                  <dd>{{ geography.level }}</dd>
                </template>

                <!-- values -->

                <template v-if="geography.statistic">
                  <dt>Statistic</dt>
                  <dd>{{ geography.statistic }}</dd>
                </template>

                <template v-if="geography.value !== undefined">
                  <dt>{{ geography.aac ? "Rate" : "Value" }}</dt>
                  <dd>{{ formatValue(geography.value, statistic.unit) }}</dd>
                </template>

                <template v-if="geography.aac !== undefined">
                  <dt>Avg. Annual Count</dt>
                  <dd>{{ formatValue(geography.aac, statistic.unit) }}</dd>
                </template>

                <div v-if="geography.value === undefined" class="col-span-full">
                  <AppLink
                    to="/sources#suppressed-values"
                    :new-tab="true"
                    class="inline-flex items-center gap-1 underline"
                  >
                    Low values may be suppressed
                    <Info />
                  </AppLink>
                </div>

                <!-- extra info -->

                <template v-if="geography.description">
                  <dt>Description</dt>
                  <dd>{{ geography.description }}</dd>
                </template>

                <!-- outreach -->

                <template
                  v-if="
                    selected.locations.some(
                      (location) => location in extraLocations,
                    )
                  "
                >
                  <template v-if="geography.fit_kits">
                    <dt>
                      <AppLink
                        to="https://medlineplus.gov/ency/patientinstructions/000704.htm"
                      >
                        FIT Kits
                      </AppLink>
                    </dt>
                    <dd>{{ formatValue(geography.fit_kits) }}</dd>
                  </template>

                  <template v-if="geography.radon_kits">
                    <dt>
                      <AppLink
                        to="https://cdphe.colorado.gov/hm/testing-your-home-radon"
                      >
                        Radon Kits
                      </AppLink>
                    </dt>
                    <dd>{{ formatValue(geography.radon_kits) }}</dd>
                  </template>

                  <template v-if="geography.community_events">
                    <dt>Community Events</dt>
                    <dd>{{ formatValue(geography.community_events) }}</dd>
                  </template>

                  <template v-if="geography.health_fairs">
                    <dt>Health Fairs</dt>
                    <dd>{{ formatValue(geography.health_fairs) }}</dd>
                  </template>

                  <template v-if="geography.educational_talks">
                    <dt>Educational Talks</dt>
                    <dd>{{ formatValue(geography.educational_talks) }}</dd>
                  </template>

                  <template v-if="geography.radio_talks">
                    <dt>Radio Talks</dt>
                    <dd>{{ formatValue(geography.radio_talks) }}</dd>
                  </template>

                  <template v-if="geography.school_church_events">
                    <dt>School/Church Events</dt>
                    <dd>{{ formatValue(geography.school_church_events) }}</dd>
                  </template>

                  <template v-if="geography.womens_wellness_centers">
                    <dt>
                      <AppLink to="https://cdphe.colorado.gov/wwc">
                        Women's Wellness Centers
                      </AppLink>
                    </dt>
                    <dd>{{
                      formatValue(geography.womens_wellness_centers)
                    }}</dd>
                  </template>

                  <template v-if="geography['2morrow_signups']">
                    <dt>
                      <AppLink
                        to="https://medschool.cuanschutz.edu/colorado-cancer-center/community/CommunityOutreachEngagement/projects-and-activities/2morrow-health-app"
                      >
                        Tobacco Cessation App Users
                      </AppLink>
                    </dt>
                    <dd>{{ formatValue(geography["2morrow_signups"]) }}</dd>
                  </template>
                </template>
              </dl>

              <!-- actions -->
              <AppButton
                v-if="selected.level === 'county'"
                :to="`/county/${geography.id}`"
                :new-tab="true"
              >
                All county data
              </AppButton>
            </template>

            <template #location-popup="{ location }">
              {{ console.debug("location", location) }}

              <dl>
                <!-- overview -->

                <template v-if="location.county">
                  <dt>County</dt>
                  <dd>{{ location.county }}</dd>
                </template>

                <template v-if="location.zip">
                  <dt>Zip</dt>
                  <dd>{{ location.zip }}</dd>
                </template>

                <template v-if="location.type">
                  <dt>Type</dt>
                  <dd>{{ location.type }}</dd>
                </template>

                <template v-if="location.name">
                  <dt>Name</dt>
                  <dd>{{ location.name }}</dd>
                </template>

                <template v-if="location.label">
                  <dt>Label</dt>
                  <dd>{{ location.label }}</dd>
                </template>

                <!-- extra info -->

                <template v-if="location.org">
                  <dt>Org</dt>
                  <dd>{{ location.org }}</dd>
                </template>

                <template v-if="typeof location.link === 'string'">
                  <dt>Link</dt>
                  <dd>
                    <AppLink :to="location.link">
                      {{ location.link.replace(/(https?:\/\/)?(www\.)?/, "") }}
                    </AppLink>
                  </dd>
                </template>

                <template v-if="location.zip_code">
                  <dt>ZIP Code</dt>
                  <dd>{{ location.zip_code }}</dd>
                </template>

                <template v-if="location.area_type">
                  <dt>Area Type</dt>
                  <dd>{{ location.area_type }}</dd>
                </template>

                <template v-if="location.representative">
                  <dt>Representative</dt>
                  <dd>{{ location.representative }}</dd>
                </template>

                <template v-if="location.party">
                  <dt>Party</dt>
                  <dd>{{ location.party }}</dd>
                </template>

                <template v-if="location.email">
                  <dt>Email</dt>
                  <dd>{{ location.email }}</dd>
                </template>

                <template v-if="location.address">
                  <dt>Address</dt>
                  <dd>{{ location.address }}</dd>
                </template>

                <template v-if="location.phone">
                  <dt>Phone</dt>
                  <dd>{{ location.phone }}</dd>
                </template>

                <template v-if="location.notes">
                  <dt>Notes</dt>
                  <dd>{{ location.notes }}</dd>
                </template>
              </dl>
            </template>
          </AppMap>
        </div>

        <!-- actions -->
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div
            id="map-download"
            class="flex flex-wrap items-center justify-center gap-2"
          >
            <AppTooltip content="Download map(s) as PNG">
              <AppButton design="accent" @click="downloadMapImage">
                <Download />
                Map
              </AppButton>
            </AppTooltip>
            <AppTooltip content="Download map(s) as GeoJSON">
              <AppButton @click="downloadMapGeo">
                <Download />
                Geo
              </AppButton>
            </AppTooltip>
          </div>

          <div
            id="map-controls"
            class="flex flex-wrap items-center justify-center gap-2"
          >
            <AppTooltip content="Zoom out">
              <AppButton @click="mapElements?.forEach((map) => map?.zoomOut())">
                <Minus />
              </AppButton>
            </AppTooltip>
            <AppTooltip content="Zoom in">
              <AppButton @click="mapElements?.forEach((map) => map?.zoomIn())">
                <Plus />
              </AppButton>
            </AppTooltip>
            <AppTooltip content="Fit view to map contents">
              <AppButton @click="fit">
                <Crop />
                Fit
              </AppButton>
            </AppTooltip>
            <AppTooltip content="View map(s) in full screen">
              <AppButton @click="fullscreen">
                <Fullscreen />
                Fullscreen
              </AppButton>
            </AppTooltip>
          </div>

          <div class="grow" />

          <div class="flex flex-wrap items-center justify-center gap-2">
            <TheTour>
              <template #trigger="{ start }">
                <AppButton class="self-center" @click="start()">
                  Tour
                  <GraduationCap />
                </AppButton>
              </template>
            </TheTour>
            <AppButton to="/contact">
              Feedback
              <MessageCircle />
            </AppButton>
            <AppButton to="/about#acknowledge" design="accent">
              Acknowledge
              <Feather />
            </AppButton>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
