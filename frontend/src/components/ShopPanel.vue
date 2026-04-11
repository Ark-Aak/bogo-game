<template>
  <section class="panel shop-panel">
    <div class="panel-heading">
      <div>
        <p class="panel-kicker">Reward Shop</p>
        <h2>积分商城</h2>
      </div>
      <span class="panel-pill">{{ prizes.length }} 个奖品</span>
    </div>

    <p class="help">规则：胜利 +100；逆序对每减少 2 个 +1 分，每增加 2 个 -1 分（均向上取整）。积分低于 0 时冷却变为 10 倍，但仍可用 PoW 解除。</p>

    <div v-if="mode === 'shop'" class="panel-subtitle">兑换奖品</div>
    <div v-if="mode === 'admin'" class="panel-subtitle">管理奖品</div>

    <div class="shop-list" v-if="prizes.length && mode === 'shop'">
      <article v-for="prize in prizes" :key="prize.id" class="shop-item">
        <div class="shop-item-main">
          <div class="shop-title-row">
            <strong>{{ prize.title }}</strong>
            <span v-if="prize.fulfillmentMode === 'auto_card'" class="shop-tag">自动发卡</span>
          </div>
          <p>{{ prize.description }}</p>
        </div>
        <div class="shop-item-meta">
          <span>{{ prize.costPoints }} 积分</span>
          <span>{{ prize.stock === null ? '不限量' : `库存 ${prize.stock}` }}</span>
          <span>{{ prize.fulfillmentMode === 'auto_card' ? '自动发卡' : '人工处理' }}</span>
        </div>
        <button @click="$emit('redeem', prize.id)" :disabled="!canRedeem(prize)">兑换</button>
      </article>
    </div>
    <p v-else class="help">暂时还没有可兑换奖品。</p>

    <div v-if="redemptions.length && mode === 'shop'" class="redemption-list">
      <h3>我的兑换记录</h3>
      <article v-for="item in redemptions" :key="item.id" class="redemption-item">
        <div>
          <strong>{{ item.prizeTitle }}</strong>
          <p class="help">{{ item.fulfillmentMode === 'auto_card' ? '自动发卡' : '人工处理' }}</p>
        </div>
        <div>
          <span>{{ item.costPoints }} 积分</span>
          <p class="help" v-if="item.cardCode">卡密：{{ item.cardCode }}</p>
        </div>
      </article>
    </div>

    <div v-if="isAdmin && mode === 'admin'" class="admin-prize-form">
      <h3>管理员奖品配置</h3>
      <div class="admin-grid">
        <input v-model="draft.title" placeholder="奖品名称" />
        <input v-model="draft.description" placeholder="奖品描述" />
        <input v-model.number="draft.costPoints" type="number" min="1" placeholder="积分" />
        <input v-model.number="draft.stock" type="number" min="0" placeholder="库存，留空不限" />
      </div>
      <div class="admin-grid compact-grid">
        <label class="toggle-row">
          <input v-model="draft.active" type="checkbox" />
          <span>上架</span>
        </label>
        <label class="toggle-row">
          <input v-model="draft.autoCard" type="checkbox" />
          <span>自动发卡</span>
        </label>
      </div>
      <button @click="submitDraft">{{ draft.id ? '更新奖品' : '新增奖品' }}</button>
      <div v-if="draft.id && draft.autoCard" class="card-import-box">
        <textarea v-model="cardCodesInput" rows="6" placeholder="每行一个卡密"></textarea>
        <button class="ghost" @click="submitCardCodes">填充卡密</button>
      </div>
      <div class="admin-list" v-if="prizes.length">
        <button v-for="prize in prizes" :key="prize.id" class="ghost" @click="editPrize(prize)">
          编辑 {{ prize.title }}{{ prize.fulfillmentMode === 'auto_card' ? ` · 自动发卡 (${prize.availableCardCount ?? 0})` : '' }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import type { Prize, PrizeRedemption } from '../types/game';

const props = defineProps<{
  mode: 'shop' | 'admin';
  isAdmin: boolean;
  rewardPoints: number;
  prizes: Prize[];
  redemptions: PrizeRedemption[];
}>();

const emit = defineEmits<{
  (event: 'redeem', prizeId: string): void;
  (event: 'create-prize', payload: { title: string; description: string; costPoints: number; stock: number | null; active: boolean; fulfillmentMode: 'manual' | 'auto_card' }): void;
  (event: 'update-prize', prizeId: string, payload: { title: string; description: string; costPoints: number; stock: number | null; active: boolean; fulfillmentMode: 'manual' | 'auto_card' }): void;
  (event: 'add-codes', prizeId: string, codes: string[]): void;
}>();

const draft = reactive<{ id: string | null; title: string; description: string; costPoints: number; stock: number | null; active: boolean; autoCard: boolean }>({
  id: null,
  title: '',
  description: '',
  costPoints: 10,
  stock: null,
  active: true,
  autoCard: false
});
const cardCodesInput = ref('');

function canRedeem(prize: Prize) {
  return prize.active && props.rewardPoints >= prize.costPoints && (prize.stock === null || prize.stock > 0);
}

function resetDraft() {
  draft.id = null;
  draft.title = '';
  draft.description = '';
  draft.costPoints = 10;
  draft.stock = null;
  draft.active = true;
  draft.autoCard = false;
  cardCodesInput.value = '';
}

function editPrize(prize: Prize) {
  draft.id = prize.id;
  draft.title = prize.title;
  draft.description = prize.description;
  draft.costPoints = prize.costPoints;
  draft.stock = prize.stock;
  draft.active = prize.active;
  draft.autoCard = prize.fulfillmentMode === 'auto_card';
  cardCodesInput.value = '';
}

function submitDraft() {
  const payload = {
    title: draft.title.trim(),
    description: draft.description.trim(),
    costPoints: draft.costPoints,
    stock: draft.stock,
    active: draft.active,
    fulfillmentMode: draft.autoCard ? 'auto_card' as const : 'manual' as const
  };

  if (draft.id) {
    emit('update-prize', draft.id, payload);
  } else {
    emit('create-prize', payload);
  }

  resetDraft();
}

function submitCardCodes() {
  if (!draft.id) {
    return;
  }

  const codes = cardCodesInput.value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (!codes.length) {
    return;
  }

  emit('add-codes', draft.id, codes);
  cardCodesInput.value = '';
}
</script>
