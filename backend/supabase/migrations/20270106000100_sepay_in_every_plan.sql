-- Homi — 20270106000100: the price table says what the product does: automatic SePay matching works on every plan.
-- Text only: no price, limit or permission changes. Lists edited by an admin keep their other lines.
-- Rollback: move 'Đối soát tự động qua SePay' back from the free plan's features to the pro plan's.

update public.subscription_plans
   set features = array_append(features, 'Đối soát tự động qua SePay')
 where code = 'free' and not ('Đối soát tự động qua SePay' = any (features));

-- pro and business list "Mọi tính năng gói …" below them, so the line is not repeated there
update public.subscription_plans
   set features = array_remove(features, 'Đối soát tự động qua SePay')
 where code = 'pro';

update public.subscription_plans
   set description = 'Cho chủ trọ có nhiều khu và nhân viên.'
 where code = 'pro' and description = 'Tự động hóa thu tiền cho nhiều khu trọ.';
