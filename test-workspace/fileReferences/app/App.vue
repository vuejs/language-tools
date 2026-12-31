<script setup lang="ts">
import Card from "@ui/Card.vue";
import TheCard from "the-card";
import { load } from "../ui/imports";

load();
</script>

<template>
	<Card heading="a" />
	<TheCard />
</template>
