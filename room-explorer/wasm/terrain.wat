;; Rebuild from room-explorer with
;; npx --yes --package=wabt@1.0.37 wat2wasm wasm/terrain.wat -o public/v008/terrain.wasm
(module
  (import "env" "memory" (memory 1))

  ;; Each row starts at an absolute height in centimetres. Recover the
  ;; remainder by summing signed 16-bit deltas, wrapping at 16 bits.
  (func (export "decode") (param $width i32) (param $rows i32)
    (local $p i32) (local $end i32) (local $sum i32)
    (local $carry v128) (local $x v128) (local $zero v128)
    (loop $row
      (local.set $end (i32.add (local.get $p) (i32.mul (local.get $width) (i32.const 2))))
      (local.set $carry (local.get $zero))
      (block $tail
        (loop $vector
          (br_if $tail (i32.gt_u (i32.add (local.get $p) (i32.const 16)) (local.get $end)))
          (local.set $x (v128.load align=2 (local.get $p)))
          ;; Inclusive prefix sum in eight lanes. Shift by 1, 2, then 4
          ;; lanes, filling the low lanes with zeros before each add.
          (local.set $x (i16x8.add (local.get $x)
            (i8x16.shuffle 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29
              (local.get $zero) (local.get $x))))
          (local.set $x (i16x8.add (local.get $x)
            (i8x16.shuffle 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27
              (local.get $zero) (local.get $x))))
          (local.set $x (i16x8.add (local.get $x)
            (i8x16.shuffle 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23
              (local.get $zero) (local.get $x))))
          (local.set $x (i16x8.add (local.get $x) (local.get $carry)))
          (v128.store align=2 (local.get $p) (local.get $x))
          ;; Broadcast the last height without crossing into scalar registers.
          (local.set $carry
            (i8x16.shuffle 14 15 14 15 14 15 14 15 14 15 14 15 14 15 14 15
              (local.get $x) (local.get $x)))
          (local.set $p (i32.add (local.get $p) (i32.const 16)))
          (br $vector)))
      ;; No vector may straddle the next row. Boston has 4,401 columns.
      (local.set $sum (i16x8.extract_lane_s 7 (local.get $carry)))
      (block $next
        (loop $scalar
          (br_if $next (i32.eq (local.get $p) (local.get $end)))
          (local.set $sum (i32.add (local.get $sum) (i32.load16_s (local.get $p))))
          (i32.store16 (local.get $p) (local.get $sum))
          (local.set $p (i32.add (local.get $p) (i32.const 2)))
          (br $scalar)))
      (br_if $row (local.tee $rows (i32.sub (local.get $rows) (i32.const 1)))))))
