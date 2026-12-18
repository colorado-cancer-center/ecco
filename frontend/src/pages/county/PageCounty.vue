<script setup lang="ts">
import type { Unit, Value } from "@/api";
import type { Groups } from "@/pages/home/PageHome.vue";
import { computed, onMounted, watch, watchEffect } from "vue";
import { getFeature, getLevel } from "@/api";
import statisticGroups from "@/api/data/statistic-groups.json";
import statisticLabels from "@/api/data/statistic-labels.json";
import AppBarChart from "@/components/AppBarChart.vue";
import AppMap from "@/components/AppMap.vue";
import AppSelect from "@/components/AppSelect.vue";
import AppTooltip from "@/components/AppTooltip.vue";
import { appTitle } from "@/meta";
import { stringParam, useParam } from "@/pages";
import { useQuery } from "@/util/composables";
import { formatValue } from "@/util/math";
import { getValue, mapEntries } from "@/util/types";
import { orderBy } from "lodash";
import basic from "./basic.json";

/** name of selected feature a */
const aName = useParam("feature-a", "Denver", stringParam);
/** name of selected feature b */
const bName = useParam("feature-b", "Colorado", stringParam);

/** statistic view options */
const viewOptions = [
  { id: "basic", label: "Basic" },
  { id: "all", label: "All" },
];

/** selected statistic view */
const view = useParam("view", viewOptions[0]!.id, stringParam);

/** load geography data */
const {
  query: loadGeography,
  data: geography,
  status: geographyStatus,
} = useQuery(() => getLevel("county"), {
  type: "FeatureCollection",
  features: [],
});
onMounted(loadGeography);

/** options for feature to compare */
const featureOptions = computed(() =>
  [{ id: "Colorado", label: "Colorado state" }].concat(
    orderBy(
      geography.value.features
        .map((feature) => String(feature.properties.name))
        .map((name) => ({ id: name, label: `${name} county` })),
      (county) => county.id,
    ),
  ),
);

/** id of feature a */
const aId = computed(() =>
  String(
    geography.value.features.find(
      (feature) => feature.properties.name === aName.value,
    )?.id ?? "",
  ),
);
/** id of feature b */
const bId = computed(() =>
  String(
    geography.value.features.find(
      (feature) => feature.properties.name === bName.value,
    )?.id ?? "",
  ),
);

/** get all data for feature a */
const {
  query: loadFeatureA,
  data: featureA,
  status: featureAStatus,
} = useQuery(() => getFeature(aId.value, aId.value ? "county" : "state"), {
  label: "",
  statistics: {},
});
watch(aId, loadFeatureA, { immediate: true });

/** get all data for feature b */
const {
  query: loadFeatureB,
  data: featureB,
  status: featureBStatus,
} = useQuery(() => getFeature(bId.value, bId.value ? "county" : "state"), {
  label: "",
  statistics: {},
});
watch(bId, loadFeatureB, { immediate: true });

/** page title */
watchEffect(() => (appTitle.value = [`${aName.value} vs. ${bName.value}`]));

/** get select chart data from county data */
const chartData = computed(() =>
  basic.map(({ title, statistics }) => {
    /** full value info for each statistic */
    const aValues = Object.fromEntries(
      statistics.map((statistic) => [
        statistic,
        featureA.value.statistics[statistic],
      ]),
    );
    const bValues = Object.fromEntries(
      statistics.map((statistic) => [
        statistic,
        featureB.value.statistics[statistic],
      ]),
    );

    /** get unit from first available */
    const unit = Object.values(aValues).find((value) => value?.unit)?.unit;

    /** get order from first available */
    const order = Object.values(aValues).find((value) => value?.order)?.order;

    /** chart series for feature a */
    const aSeries = mapEntries(aValues, (key, value) => [
      getValue(statisticLabels, key) ?? key,
      value?.value,
    ]);

    /** chart series for feature b */
    const bSeries = mapEntries(bValues, (key, value) => [
      getValue(statisticLabels, key) ?? key,
      value?.value,
    ]);

    /** chart series */
    const data = {
      ...(Object.values(aSeries).some(Boolean) ? { a: aSeries } : undefined),
      ...(Object.values(bSeries).some(Boolean) ? { b: bSeries } : undefined),
    };

    return { title, unit, order, data };
  }),
);

/** statistic groups to flat list */
const flatGroups = computed(() => {
  type StatisticOrGroup =
    | { group: string; depth: number }
    | {
        label: string;
        valueA?: Value;
        compare?: string;
        valueB?: Value;
        unit?: Unit;
      };

  const recurse = (
    groups: Groups = statisticGroups,
    depth = 0,
  ): StatisticOrGroup[] =>
    Object.entries(groups).flatMap(([statisticOrGroup, subgroups]) => {
      /** group heading */
      if (subgroups)
        return [
          { group: statisticOrGroup, depth },
          ...recurse(subgroups, depth + 1),
        ];

      /** statistic details */
      const label =
        getValue(statisticLabels, statisticOrGroup) ?? statisticOrGroup;
      const valueA = featureA.value.statistics[statisticOrGroup]?.value;
      const valueB = featureB.value.statistics[statisticOrGroup]?.value;
      let compare = undefined;
      if (
        valueA !== undefined &&
        valueB !== undefined &&
        typeof valueA === "number" &&
        typeof valueB === "number"
      ) {
        if (valueA > valueB) compare = ">";
        else if (valueA < valueB) compare = "<";
        else compare = "=";
      }
      const unit = featureA.value.statistics[statisticOrGroup]?.unit;

      return [{ label, valueA, compare, valueB, unit }];
    });

  return recurse();
});
</script>

<template>
  <section class="text-center [--content:140]">
    <div
      class="grid grid-cols-[1fr_min-content_1fr] place-items-center gap-4 max-sm:gap-2"
      :class="[
        geographyStatus === 'loading' && 'animate-loading',
        geographyStatus === 'error' && 'animate-error',
      ]"
    >
      <h1 class="contents text-base">
        <AppSelect
          v-model="aName"
          class="w-full *:bg-light-gold"
          :options="featureOptions"
        />
        <div>vs.</div>
        <AppSelect
          v-model="bName"
          class="w-full *:bg-dark-gray **:text-white"
          :options="featureOptions"
        />
      </h1>

      <AppMap
        class="aspect-4/3 w-full"
        :class="[
          geographyStatus === 'loading' && 'animate-loading',
          geographyStatus === 'error' && 'animate-error',
        ]"
        :geography="geography"
        :highlight="aId"
      />
      <div>vs.</div>
      <AppMap
        class="aspect-4/3 w-full"
        :class="[
          geographyStatus === 'loading' && 'animate-loading',
          geographyStatus === 'error' && 'animate-error',
        ]"
        :geography="geography"
        :highlight="bId"
      />

      <div>
        Population
        <span class="rounded-md bg-light-gold p-1">
          {{
            formatValue(
              featureA.statistics["sociodemographics;Total"]?.value ?? "-",
              featureA.statistics["sociodemographics;Total"]?.unit,
              true,
            )
          }}
        </span>
      </div>
      <div></div>
      <div>
        Population
        <span class="rounded-md bg-dark-gray p-1 text-white">
          {{
            formatValue(
              featureB.statistics["sociodemographics;Total"]?.value ?? "-",
              featureB.statistics["sociodemographics;Total"]?.unit,
              true,
            )
          }}
        </span>
      </div>
    </div>
  </section>

  <section
    :class="[
      (geographyStatus === 'loading' ||
        featureAStatus === 'loading' ||
        featureBStatus === 'loading') &&
        'animate-loading',
      (geographyStatus === 'error' ||
        featureAStatus === 'error' ||
        featureBStatus === 'error') &&
        'animate-error',
      view === 'all' && '[--content:200]',
    ]"
  >
    <AppSelect
      v-model="view"
      :options="viewOptions"
      class="w-30 self-center"
      label="Data view"
    />

    <template v-if="view === 'basic'">
      <div
        class="grid grid-cols-[repeat(auto-fit,minmax(min(--spacing(100),100%),1fr))] place-content-center place-items-center gap-16"
      >
        <AppBarChart
          v-for="(chart, index) in chartData"
          :key="index"
          :title="chart.title"
          :data="chart.data"
          :unit="chart.unit"
          :order="chart.order"
        />
      </div>
    </template>

    <template v-else-if="view === 'all'">
      <div
        class="grid grid-cols-[1fr_max-content_max-content_max-content] items-center gap-1 text-center *:rounded-md *:p-1"
      >
        <template v-for="(statisticOrGroup, index) in flatGroups" :key="index">
          <template v-if="'group' in statisticOrGroup">
            <component
              :is="`h${statisticOrGroup.depth + 2}`"
              class="col-span-full text-left"
              :class="[
                statisticOrGroup.depth === 0 && 'not-first:mt-12 not-last:mb-4',
                statisticOrGroup.depth === 1 && 'not-first:mt-8 not-last:mb-2',
              ]"
            >
              {{ statisticOrGroup.group }}
            </component>
          </template>
          <template v-else>
            <span class="text-left">{{ statisticOrGroup.label }}</span>
            <AppTooltip
              v-if="
                statisticOrGroup.valueA !== undefined &&
                statisticOrGroup.unit !== undefined
              "
              :content="
                formatValue(statisticOrGroup.valueA!, statisticOrGroup.unit!)
              "
            >
              <span class="bg-light-gold">
                {{
                  formatValue(
                    statisticOrGroup.valueA!,
                    statisticOrGroup.unit!,
                    true,
                  )
                }}
              </span>
            </AppTooltip>
            <span v-else />
            <span>{{ statisticOrGroup.compare }}</span>
            <AppTooltip
              v-if="
                statisticOrGroup.valueB !== undefined &&
                statisticOrGroup.unit !== undefined
              "
              :content="
                formatValue(statisticOrGroup.valueB!, statisticOrGroup.unit!)
              "
            >
              <span class="bg-dark-gray text-white">
                {{
                  formatValue(
                    statisticOrGroup.valueB!,
                    statisticOrGroup.unit!,
                    true,
                  )
                }}
              </span>
            </AppTooltip>
            <span v-else />
          </template>
        </template>
      </div>
    </template>
  </section>
</template>
