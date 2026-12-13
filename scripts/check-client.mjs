import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const lock = readFileSync(
  new URL("../pnpm-lock.yaml", import.meta.url),
  "utf8",
);
const current = "0.41.0";
for (const [version, sha256, sha512] of [
  [
    "0.5.0",
    "53c119750398d610c92a6d4df2c6a6bfbde009a7216fa6a6b22dcd9b2e46500f",
    undefined,
  ],
  [
    "0.6.0",
    "ac92f682e0d37c5c63d62c50169142c2d0473f9c11df153614829e8602878a51",
    "eba6fa69114e6f9b3dc90c00b101aa253f3ff1f35350fadf66e9f96af72e721fecb22b81af4729526a7968c55de27e427d98a91e732813a70916ad77d93ec004",
  ],
  [
    "0.7.0",
    "1bfca737bcb7557ea39806c704b6aaea58e38679ad384a5111deddc699c45633",
    "2476f6897697d00ea129d1002286d3a75e49392cf16ea28a95abf2479e9c38566684d2aefb226527e825422afa6eee4d4f8dfe8b73d3113d1468662337adffe5",
  ],
  [
    "0.9.0",
    "82aeea21ef4cc927b59858cef8de1ecc15356943fa439ead5f742c7d2b0a17b9",
    "11fd7b2ed6e9ca5ea8c597ed8adbfec4d3c0da239990242a2cf8f13e79f6779934ee8b6288b8af693b25d6c684de26bf75026081d8dea097029ae53470832530",
  ],
  ["0.10.0", "26e6796631777bfaef2d66ba239529cce41fab4f5ba6d27e7722a7aedb805fdd", "0a569deab5c5fd1858e66f8b0ee5e035616dab4d2011fbb805784c7172563b1ef8ebb37440c1b980a84800e6a24d6a90396b6eb5c3d5f1bdf098aff55ff4c320"],
  ["0.11.0", "cb45548e07b9802cce43a28d106eac4be2ea5ce59e60ba455ee7938efa81634c", "5921e6816aa58ee7aabaabcfed5b18be5b4ee25be2db459a4155acb1da82160a472e62de81e1cf69a55d479d92fa9db581d6c5ede18704d85fd375ca870178b3"],
  ["0.12.0", "bebddbc5f729433d1dcb1d85ef8c2272a8399ce019442e53cf247c30db222a0c", "082328e54539e5cd520f7a9fc139ee6dd4d2ae4612534a0496c25716e2ed54fc00daff4f8d328369c6ab4ec4ef11afa164013f3e50970c7cbf56b227890d12fc"],
  ["0.13.0", "972622eee1b3318bfd1ea7f52cf8fb6354655dd8dd870f22f9a5ec01bfd0f0f8", "e357d87e5b0031e3a889a0d9ecdb421c51a17dd1de397760d7492a699c5e5b2f3297f34f9c2bea3adfbc8bcfc9efc242fc99006e4e157dde8c5edf4b677ab9da"],
  ["0.14.0", "5c1555fa728c11ada5c317d1030d908bf68270dfc26c1687c1ca3911b08248fe", "1505ccbaa8c3055606411594a9c89fa8e6cc9103e6c9f939b066ea70d38e16d892c10967ed6ea6678a1570f94f18e8b087cdda061dae1b2584074ca4733b4466"],
  ["0.15.0", "2ed386c7820a9e5fcc1c0281eb2f3dd8dfd4373fd417318b8770a49e0df47c38", "20d06216e79449594878e7c1b49200f13467404fc6d37cc18058bdad970bf9f69f4a1538d6231e4bb66a06b4167a8060f89f85b86f91d999f80e272cf41053c7"],
  ["0.16.0", "4d82233a39adbf00cbfef0150a9187e85ae50728099474babdfb7734b2613c2e", "4c5ef4029f20f1a0005cd109c64635e73a427725031a92fe7d98e6e00b7cf60184f5840758052d40721f9845b4f9669b116f06d90e1d114e6bb71492ff419b8d"],
  ["0.17.0", "6be03abfe1d8eb89f3d40c73ac5298ca114a1255e06f7420c2f2d69ee57a5548", "b35ba7e6fba11d50e9363f695bb1467dc943138fb175be6eed7c60143373b395f1bae4cd3eef86096b4e05045557cd07033d9272714fda8d8f1372df1b484e38"],
  ["0.18.0", "f0192a7f81ea44c17476f0d13173c30fb1b6f3d19f0f2c6df5b2fad11233d23b", "17589722eeb783b1db53b41d02e847a3173578846d036b8b8bf776d69822abdd905723fce5ba612eb261cb0c95fa54621fa6a39d10a73d87df81dae367f18820"],
  ["0.19.0", "b8737bb58e8e67b3f83415fdc9b9f383a8ea4c9ecc223aacd26ef658af64a72e", "755328268d31de9869e64aeb39944bd430da1d95865778f24f8b9b00db519e0a867fdebb9255493b4ecbde4ab011ad1a8892bd225f30dd4cadda5fe37f06984d"],
  ["0.21.0", "8b2a2782f10eab07092e500ea81b9c4211913040dbcf2381dade81d8c5a53e8f", "bb93f369cc3cd1266196890f8869afdfabc371d5b4beeb8437f66a330674869e9b8edc0f8e7902aaa928b31ee69184964228c2dd29e88ea23eb2bba3da0d4658"],
  ["0.22.0", "0a06ac0aee5a69b0e606a98c13bab2a8cfadb69dbf5560c1bef74c92f5772e31", "9ef9229aa8a9b4afef94063d0eb436624dd6a954389b93e1608f6b105699e43195849f5143ef47e7dc20fae55e9b5ced24927462a37024454df752b4b40aac0f"],
  ["0.23.0", "2b524f01f38b87704aced6755c4ee1afb4360dbc983cac337cd3e06d7931d8b7", "cf1196465cb5121e7b6b608d921d66c98265d1aabb8bf5a73b44101282cb3b17a3442b39e5e72d306c56e9d088aa7bc86dfd0e4912c5ccc9aa34a5b2ee07a948"],
  ["0.24.0", "b1617cfa464e5d31651c8f4e4e2515d7d3c115428c50b6e0122aba1362877e8b", "44c598e9adff891437999328b570245d06633110d0ac57d3ab7346f2a6e55ebd91ea5cdab289c92b4fbbbb6f2c6363e8d81505e14ea1170347cea40e663c7839"],
  ["0.25.0", "80054dff0ea86c1a019be629fbdfd38d11b7b079883d9eedabbfa042f7e46bd5", "0619a107d02d3d3a319bc50689de92a7fe71ebd52a9c877f1f1ea338f91f19c589cf1a46bbd59392ce00fdcda31afcc892611f54222e1248343d13fd89f0c3a6"],
  ["0.26.0", "d9c000b6e7135ece6ee6a16bb22a43f57b32e06d9f7bcd61c9e2e228affff537", "19ae236fb5388cae606167fb0740cb32ee6524887699275cdcfabb12979c44da988b1fcf577b16063275178c6e957629128aead629cb8bb9febcb15d7c59f35e"],
  ["0.27.0", "729e6853d83f9c88d524700991c8e84130df07b80e94507efe3ffa049dd24062", "06db67e946eefdaee1a937f4a3f19bd578ae34e84f541b70cc601594ffdd63a6e3468bd53971a89a6e8665943132f95c73f1f36076e479d674d013d2df782f6d"],
  ["0.28.0", "44147fad731c2625412b389403faf09ae1b18b316f5a60a52f5ce827cc550f4a", "b6b6c402352dabb97f71ec9f1a7830c34dfc722ea724b7ff6e106b4d11baf86733d929ac9a220183f6d7836516e1329871480ecba34f699ba3e3dbe9f3fe5a72"],
  ["0.29.0", "e65351b070f63d00c29a5524394b48e8cffe9a945e471b1cf26ad359263c69f2", "aa7a4dae2753717e531dae0a9db3a5f4122dd98017f28942131f183e9c746867e204bf1da0c9184615e63f10d60fb32ac6870335c19038ae822428ad1ff01e39"],
  ["0.30.0", "2a8b95ef630593c549b1f4eff5bae7c67553422d1b52009deddf65f6869f8d9f", "4e3993a0fa30b95dcecbc025dd994beadb10281bbabce3baaacd38e88f6f90551123283e1f1da8a41f86beea96d14349fabd2f073012acaea2cb33933b0eee07"],
  ["0.31.0", "aaa95a00045e9a2ee467e197d986e5a6df8e9210edc67be1b5140ed657cdf346", "ad50ff50a5f076aa0ec1ad872b40a53bd7d3da33ffdfb2a7c26c7696d6512e6ecde53b8f001e39c2fafee49eaa269d5cf30fc3f5018bf36079dafd6c1d4cd7ff"],
  ["0.32.0", "762dfd5900e6082175d9e6e222068e40e59c59f96a729b46d1512d51e469c4c3", "961b81f2069ce6aadf416fc7e194dd225bf2b4471cebbf610d0a8835b8e318ec27531cfa6ba03cbc78c21d71a26452aca78afdbd226b2f001f95893062a9113a"],
  ["0.33.0", "9594dc96d992ad0241a95ae85a48ad5bbf3cda3f30585f73bd4c854deb223081", "f5d75e4ba3f9c7ca7f901996edfd6092b10f0fb35149f789fb3e41afaf033ea7927c7a3f1b6ef12be4ba81e1766a1cdee9be21b18c1e12d680889b445f60f84b"],
  ["0.34.0", "4024f7cb7d39032d431cd04776e9b16c173b6fac81b4006a119527d14eef64e5", "bd127053f323b1618e9e83de23723fc017e6afb5dc0c7d57542a6c58e778f8356ba2900a337af9c81b879b044e4ad14fd0f517726756fdb58b1d118d93a8fb32"],
  ["0.35.0", "09630ef27bbe21371243cb8a71bb47f988187715aeb29c62f7e18de82e012041", "2d495caf6f0048ce3b8938e0e6c7a68b7ebe42b4e7ebc1bbd61a6a494f8bacba2dfa59040a063b997df15d57e1b5e64d4b3096d8485b76dc8ea0177aa05c9819"],
  ["0.36.0", "cf38a760a4fab998bfb299623bc99f61b17bfeabe0b48248c95a25fdafe9df6a", "9fe72120012ad536b9f079b30069fb964e7db585cac30b7b36502f303cde138859b2897af2986a58857a381b6193d83e7437c6f7506bfee4e37be70e221733d7"],
  ["0.37.0", "72319a48e89046d9d8ec9fc28ce01823de39cca9aa0dd4e1b237ec0402b907e4", "ff9c513de1e85d3f7cc20d36f0f681108934b0f9e44f8f9c7bb02180ddd3b3e975a9cf61a5a3e29afa7902fbc5e7ba4d71e0ae1b1e6a1a701ff23871ce510cd3"],
  ["0.38.0", "7c461456a58943d24ad25196dc50ba0dfdffd2781f0dab7e7bb4aca957005589", "1fffcecdaca3869f2acf9ffdc4026977ae505f622a76d4cb1dfdda0c9c245e22de210f862d5e666c3d0cfe33d1cfb9f3440707c5da3e50ddb7b01dbff6f7beb9"],
  ["0.41.0", "93e1f0ff2136ff2c08b868e2bbe9314f2420c82d79b8ffb48a6af598589c0dd1", "a9fb8254381c64c378dfc9fa64855bf31199c951adf1d3a5fffbb08792130d56b9cfbbc85d93d56b6715142841400853f0f6f12394e980297faded515210cc68"],
]) {
  const data = readFileSync(
    new URL(`../vendor/maia-mud-client-${version}.tgz`, import.meta.url),
  );
  if (createHash("sha256").update(data).digest("hex") !== sha256)
    throw new Error("client制品摘要不匹配");
  if (
    sha512 &&
    (createHash("sha512").update(data).digest("hex") !== sha512 ||
      (version === current &&
        !lock.includes(
          `sha512-${Buffer.from(sha512, "hex").toString("base64")}`,
        )))
  )
    throw new Error("client完整性未锁定");
}
const installed = JSON.parse(readFileSync(
  new URL("../package.json", import.meta.resolve("maia-mud-client")),
  "utf8",
));
if (installed.version !== current) throw new Error("client 实际安装版本不匹配");
const client = await import("maia-mud-client");
for (const key of [
  "createClient",
  "getSession",
  "listPlugins",
  "registerPlugin",
  "enablePluginVersion",
  "listWecomPluginOperations",
  "listMembers",
  "logout",
  "downloadTerminalInstaller",
  "listTerminals",
  "listAccounts",
  "getWorkAccountNameConfig",
  "getTerminal",
  "changeTerminalAccess",
  "renameTerminal",
  "issueTerminalActivation",
  "createWecomInstallOperation",
  "getWecomInstallRecoverySource",
  "createWecomInstallRecovery",
  "getWecomInstallRecovery",
  "completeWecomInstallRecovery",
  "getWecomInstallOperation",
  "completeWecomInstallOperation",
  "listChannelAppInstances",
  "getChannelAppInstance",
  "listContacts",
  "listContactDepartments",
  "getTerminalBindingNameConfig",
  "listAffectedFixedTasks",
  "getFixedTask",
  "getTerminalTaskQueue",
  "getWecomTaskExecution",
  "launchWecomTaskStep",
  "confirmWecomTaskStep",
  "getAccountReadiness",
  "setTerminalUseGrant",
  "setAccountUseGrant",
  "publishTerminalConfiguration",
  "requestContactSync",
  "getContactSync",
  "createNameContext",
  "getNameContext",
  "completeNameContext",
  "getNameComponentConfig",
  "getBoundNameComponentConfig",
  "issueTerminalBindingOperation",
  "checkTerminalBindingExit",
  "unbindTerminalAccount",
  "getTerminalBindingOperation",
  "cancelTerminalBindingOperation",
  "startTerminalBindingPage",
  "completeTerminalBindingPage",
  "startWecomAccountAuthorization",
  "completeWecomAccountAuthorization",
  "getWecomAccountStatus",
  "getWecomAccountProfile",
  "bindWecomAccount",
])
  if (typeof client[key] !== "function") throw new Error("client导出缺失");
const schemas = await import("maia-mud-client/schemas");
for (const key of [
  "PluginErrorViewSchema",
  "PluginBundleSchema",
  "PluginWorkspaceSchema",
  "PluginVersionParamsSchema",
  "PluginCatalogItemSchema",
  "PluginCatalogSchema",
  "WecomPluginOperationsSchema",
  "BoundNameComponentConfigSchema",
  "TerminalBindingNameConfigSchema",
  "ContactDepartmentPageSchema",
  "AffectedTaskResponseSchema",
  "FixedTaskDetailResponseSchema",
  "AccountReadinessViewSchema",
  "InstallViewSchema",
  "InstallRecoveryInputSchema",
  "InstallRecoveryCompleteSchema",
  "InstallRecoverySourceQuerySchema",
  "InstallRecoverySourceViewSchema",
  "InstallRecoveryViewSchema",
  "BindingOperationViewSchema",
  "BindingExitCheckViewSchema",
  "UnbindTerminalAccountInputSchema",
  "BindingPageStartInputSchema",
  "BindingPageStartViewSchema",
  "BindingPageCompleteInputSchema",
  "BindingPageCompleteViewSchema",
  "WecomAccountAuthorizeViewSchema",
  "WecomAccountCompleteInputSchema",
  "WecomAccountCompleteViewSchema",
  "WecomAccountStatusViewSchema",
  "WecomAccountProfileViewSchema",
  "WecomTaskExecutionViewSchema",
  "TerminalTaskQueueViewSchema",
  "WecomTaskStepViewSchema",
  "WecomTaskStepConfirmViewSchema",
  "WecomAccountBindInputSchema",
  "WecomAccountBindViewSchema",
  "ChannelInstanceViewSchema",
  "TerminalPageSchema",
  "TerminalViewSchema",
  "TerminalAccessChangeSchema",
  "TerminalAccessViewSchema",
  "TerminalRenameViewSchema",
])
  if (!schemas[key]) throw new Error("client Schema导出缺失");
console.log(
  `maia-mud-client@${current} SHA256/SHA512、锁完整性、接入管理、绑定、执行状态与 Plugin SDK/Schema 校验通过`,
);
