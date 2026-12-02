<script lang="ts">
  import ImageCropper from "../src/image-cropper.svelte";

  let zoom = $state(1);
</script>

<ImageCropper src="a.png" label="Photo" maxZoom={3} bind:zoom />
<output>{zoom}</output>
