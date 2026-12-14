package example.fae;

import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SpecVersion;
import com.networknt.schema.ValidationMessage;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@SpringBootApplication
@RestController
public class FaeApplication {
    private final ObjectMapper mapper;
    private final Contract users;
    private final Contract orders;

    public FaeApplication(ObjectMapper mapper) throws IOException {
        this.mapper = mapper;
        this.users = load("user");
        this.orders = load("order");
    }

    private record Contract(String name, JsonNode definition, JsonSchema schema) {}

    private Contract load(String name) throws IOException {
        try (var stream = new ClassPathResource(name + ".v1.json").getInputStream()) {
            var definition = mapper.readTree(stream);
            var factory = JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012);
            return new Contract(name.toUpperCase(Locale.ROOT), definition, factory.getSchema(definition));
        }
    }

    @GetMapping("/users/{id}")
    public ResponseEntity<?> user(@PathVariable String id) {
        var row = mapper.createObjectNode().put("id", id).put("user_name", "小華");
        var email = id.toLowerCase(Locale.ROOT) + "@example.com";
        row.put(id.equals("renamed") ? "email" : "email_address", email);
        if (id.equals("wrong")) row.put("id", 42);
        if (id.equals("extra")) row.put("locale", "zh-TW");
        return response(users, id, row);
    }

    @GetMapping("/orders/{id}")
    public ResponseEntity<?> order(@PathVariable String id) {
        var items = List.of(Map.of("sku", "茶", "cents", id.equals("wrong") ? "125" : 125),
                            Map.of("sku", "B", "cents", 50));
        return response(orders, id, mapper.valueToTree(Map.of("id", id, "items", items)));
    }

    private ResponseEntity<?> response(Contract contract, String id, JsonNode row) {
        if (id.equals("missing")) {
            return ResponseEntity.status(404).body(Map.of("code", contract.name + "_NOT_FOUND"));
        }
        var errors = contract.schema.validate(row);
        if (errors.isEmpty()) return ResponseEntity.ok(row);
        return ResponseEntity.internalServerError().body(Map.of(
            "code", "INVALID_" + contract.name + "_RAW",
            "diagnostic", diagnostic(contract.definition, errors.iterator().next())));
    }

    private Map<String, String> diagnostic(JsonNode definition, ValidationMessage failure) {
        var path = failure.getInstanceLocation().toString();
        var missing = failure.getType().equals("required");
        String expected;
        if (missing) {
            var key = failure.getProperty();
            path += "." + key;
            expected = definition.path("properties").path(key).path("type").asText("required field");
        } else {
            expected = failure.getSchemaNode().asText(failure.getType());
        }
        var actual = missing ? "missing" : failure.getInstanceNode().getNodeType().name().toLowerCase(Locale.ROOT);
        return Map.of("code", "FAE110", "path", path, "actual", actual, "expected", expected,
            "help", "Return " + path + " as " + expected + " before mapping the entity.");
    }

    public static void main(String[] args) throws IOException {
        var application = new SpringApplication(FaeApplication.class);
        application.setDefaultProperties(Map.of("server.address", "127.0.0.1", "server.port", "0",
            "spring.main.banner-mode", "off", "logging.level.root", "WARN"));
        try (var context = (ServletWebServerApplicationContext) application.run(args)) {
            System.out.println("FAE_PORT=" + context.getWebServer().getPort());
            System.in.read(); // The test harness closes stdin at shutdown.
        }
    }
}
